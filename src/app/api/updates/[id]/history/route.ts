export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth-guard";
import { mergeHistory } from "@/lib/update-revisions";

// Part 49 (WS193). An update's edit history. Admins only (Q184 A). Never used by share, PDF or digest.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { error } = await requireAdmin();
    if (error) return error;

    const update = await db.update.findUnique({
      where: { id },
      select: { id: true, status: true, sentAt: true, createdBy: { select: { name: true, email: true } } },
    });
    if (!update) return NextResponse.json({ error: "Update not found" }, { status: 404 });

    const [revisions, auditRows] = await Promise.all([
      db.updateRevision.findMany({
        where: { updateId: id },
        orderBy: { createdAt: "desc" },
        take: 200,
        select: {
          createdAt: true,
          editedByEmail: true,
          editedBy: { select: { name: true, email: true } },
          changed: true,
          titleBefore: true,
          titleAfter: true,
          periodBefore: true,
          periodAfter: true,
          bodyBefore: true,
          bodyAfter: true,
          figuresBefore: true,
          figuresAfter: true,
        },
      }),
      // Older edits (no revision row) and figure changes made outside the edit screen (JC-EH-I).
      db.auditLog.findMany({
        where: {
          OR: [
            { action: { in: ["UPDATE_EDITED", "UPDATE_FIGURES_RECORDED"] }, targetType: "Update", targetId: id },
            {
              action: "METRIC_VALUE_DELETED",
              targetType: "MetricValue",
              metadata: { path: ["updateId"], equals: id },
              ...(update.sentAt ? { createdAt: { gte: update.sentAt } } : {}),
            },
          ],
        },
        orderBy: { createdAt: "desc" },
        take: 200,
        select: { action: true, createdAt: true, actorId: true, actorEmail: true, metadata: true },
      }),
    ]);

    const actorIds = Array.from(new Set(auditRows.map((a) => a.actorId).filter((v): v is string => !!v)));
    const actors = actorIds.length
      ? await db.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true } })
      : [];
    const names = new Map(actors.map((u) => [u.id, u.name]));

    return NextResponse.json({
      published: update.sentAt
        ? { at: update.sentAt, by: update.createdBy?.name || update.createdBy?.email || null }
        : null,
      entries: mergeHistory(id, revisions, auditRows, names),
    });
  } catch (err) {
    console.error("GET /api/updates/[id]/history error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
