export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireCompanyAccess, requireCompanyWriteAccess } from "@/lib/auth-guard";
import { sendUpdatePublishedEmail } from "@/lib/email";
import { textFiguresAvailable } from "@/lib/text-figure-actions";
import { metricEntriesError } from "@/lib/update-metric-entries";
import { logAdminAction } from "@/lib/audit";

type TransactionClient = Parameters<Parameters<typeof db.$transaction>[0]>[0];

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { user, error } = await requireCompanyAccess(id);
    if (error) return error;

    const { searchParams } = new URL(request.url);
    const limitParam = searchParams.get("limit");
    const limit = limitParam ? parseInt(limitParam, 10) : undefined;

    const updates = await db.update.findMany({
      where: { companyId: id },
      orderBy: { createdAt: "desc" },
      ...(limit && limit > 0 ? { take: limit } : {}),
      include: {
        _count: {
          select: {
            comments: true,
            documents: true,
          },
        },
        createdBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    // Part 45 (WS151): sourceRef (Slack link, sender domain) and filedAt are admin-only.
    if (!user!.roles.includes("ADMIN")) {
      return NextResponse.json(
        updates.map((u) => {
          const { sourceRef: _sourceRef, filedAt: _filedAt, ...rest } = u;
          void _sourceRef;
          void _filedAt;
          return rest;
        })
      );
    }

    return NextResponse.json(updates);
  } catch (err) {
    console.error("GET /api/companies/[id]/updates error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { user, error } = await requireCompanyWriteAccess(id);
    if (error) return error;

    const body = await request.json();
    const { period, title, body: updateBody, status, metrics, scheduledFor } = body;

    if (!period || typeof period !== "string") {
      return NextResponse.json(
        { error: "Period is required" },
        { status: 400 }
      );
    }

    if (!title || typeof title !== "string") {
      return NextResponse.json(
        { error: "Title is required" },
        { status: 400 }
      );
    }

    if (!updateBody || typeof updateBody !== "string") {
      return NextResponse.json(
        { error: "Body is required" },
        { status: 400 }
      );
    }

    const validStatuses = ["DRAFT", "SENT"];
    const updateStatus = status && validStatuses.includes(status) ? status : "DRAFT";

    // Scheduling is only meaningful for drafts — publishing now supersedes it.
    let scheduledForDate: Date | null = null;
    if (scheduledFor !== undefined && scheduledFor !== null) {
      if (updateStatus === "SENT") {
        return NextResponse.json({ error: "Only drafts can be scheduled" }, { status: 400 });
      }
      const parsed = new Date(scheduledFor);
      if (isNaN(parsed.getTime())) {
        return NextResponse.json({ error: "Invalid scheduled date" }, { status: 400 });
      }
      if (parsed.getTime() <= Date.now()) {
        return NextResponse.json({ error: "Scheduled date must be in the future" }, { status: 400 });
      }
      scheduledForDate = parsed;
    }

    // B-360: refuse malformed metric entries instead of writing junk or
    // dropping them. Wording reuses the single-value metric route's errors.
    // B-366: the checks live in one helper PATCH /api/updates/[id] shares.
    if (Array.isArray(metrics)) {
      const bad = metricEntriesError(metrics);
      if (bad) return NextResponse.json({ error: bad }, { status: 400 });
    }

    // F152: every metric definition must belong to this company.
    const isAdmin = user!.roles.includes("ADMIN");
    if (Array.isArray(metrics) && metrics.length > 0) {
      const ids = Array.from(
        new Set(metrics.map((m: { metricDefinitionId: string }) => m.metricDefinitionId))
      ).filter((v): v is string => typeof v === "string");
      const defs = await db.metricDefinition.findMany({
        where: { id: { in: ids } },
        select: { id: true, companyId: true },
      });
      const owned = new Map(defs.map((d) => [d.id, d.companyId]));
      const allOwn = metrics.every(
        (m: { metricDefinitionId: string }) => owned.get(m.metricDefinitionId) === id
      );
      if (!allOwn) {
        return NextResponse.json(
          { error: "That metric belongs to another company." },
          { status: 400 }
        );
      }
    }

    const update = await db.$transaction(async (tx: TransactionClient) => {
      const newUpdate = await tx.update.create({
        data: {
          companyId: id,
          createdById: user!.id,
          period: period.trim(),
          title: title.trim(),
          body: updateBody,
          status: updateStatus,
          sentAt: updateStatus === "SENT" ? new Date() : null,
          scheduledFor: scheduledForDate,
        },
      });

      // Create metric values if provided
      if (Array.isArray(metrics) && metrics.length > 0) {
        const metricData = metrics.map(
          (m: { metricDefinitionId: string; value: number; date: string }) => ({
            metricDefinitionId: m.metricDefinitionId,
            value: m.value,
            date: new Date(m.date),
            updateId: newUpdate.id,
            ...(isAdmin ? { enteredById: user!.id } : {}),
          })
        );

        await tx.metricValue.createMany({
          data: metricData,
        });
      }

      return newUpdate;
    });

    // B-366 (F212): an audit row for an update written on the web, as Marge's path has. Ids, counts and
    // flags only: never the update's words, metric names or figures.
    const metricCount = Array.isArray(metrics) ? metrics.length : 0;
    await logAdminAction(user!, "UPDATE_CREATED", {
      targetType: "Update",
      targetId: update.id,
      metadata: {
        companyId: id,
        updateId: update.id,
        source: "FOUNDER",
        createdByAdmin: isAdmin,
        published: updateStatus === "SENT",
        scheduled: !!scheduledForDate,
        metricCount,
        ...(metricCount > 0
          ? { definitionIds: Array.from(new Set(metrics.map((m: { metricDefinitionId: string }) => m.metricDefinitionId))) }
          : {}),
      },
    });

    // Fetch the full update with relations
    const fullUpdate = await db.update.findUnique({
      where: { id: update.id },
      include: {
        metricValues: {
          include: { metricDefinition: true },
        },
        _count: {
          select: {
            comments: true,
            documents: true,
          },
        },
      },
    });

    // Send email if published immediately
    if (updateStatus === "SENT" && fullUpdate) {
      try {
        const company = await db.company.findUnique({
          where: { id },
          select: { name: true },
        });
        if (company) {
          await sendUpdatePublishedEmail({
            companyName: company.name,
            companyId: id,
            updateId: fullUpdate.id,
            title: fullUpdate.title,
            period: fullUpdate.period,
            body: fullUpdate.body,
            metrics: fullUpdate.metricValues.map((mv) => ({
              name: mv.metricDefinition.name,
              unit: mv.metricDefinition.unit,
              value: Number(mv.value),
            })),
          });
        }
      } catch (emailErr) {
        console.error("Failed to send publish email:", emailErr);
      }
    }

    // Part 47: whether the update's page will offer the figures list (field added; nothing removed).
    const figuresAvailable = fullUpdate ? textFiguresAvailable(user!, fullUpdate) : false;
    return NextResponse.json(fullUpdate ? { ...fullUpdate, figuresAvailable } : fullUpdate, { status: 201 });
  } catch (err) {
    console.error("POST /api/companies/[id]/updates error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
