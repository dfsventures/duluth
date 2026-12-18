export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireCompanyWriteAccess } from "@/lib/auth-guard";
import { logAdminAction } from "@/lib/audit";
import { isRememberChoice, metricNameKey, RULE_KINDS, RULE_REASONS, type RememberChoice } from "@/lib/metric-names";

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Removes a metric and its figures. Part 46 (WS173): an optional JSON body
 * `{ remember?: "not_tracked" | "same_as"; sameAsId?: string }` lets an admin
 * say why, and Molly remembers it for this company. No body = today's
 * behaviour. Every removal is audited.
 */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string; metricId: string }> }
) {
  try {
    const { id, metricId } = await params;
    const { user, error } = await requireCompanyWriteAccess(id);
    if (error) return error;

    let remember: RememberChoice | null = null;
    let sameAsId: string | null = null;
    const raw = await request.text().catch(() => "");
    if (raw.trim()) {
      let body: unknown;
      try {
        body = JSON.parse(raw);
      } catch {
        return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
      }
      const b = (body ?? {}) as { remember?: unknown; sameAsId?: unknown };
      if (b.remember !== undefined && b.remember !== null) {
        if (!isRememberChoice(b.remember)) {
          return NextResponse.json({ error: "remember must be \"not_tracked\" or \"same_as\"" }, { status: 400 });
        }
        remember = b.remember;
      }
      if (remember === "same_as") {
        if (typeof b.sameAsId !== "string" || !b.sameAsId) {
          return NextResponse.json({ error: "sameAsId is required with same_as" }, { status: 400 });
        }
        sameAsId = b.sameAsId;
      }
    }

    // Only admins can teach Molly about names (F181).
    if (remember && !user!.roles.includes("ADMIN")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const definition = await db.metricDefinition.findUnique({
      where: { id: metricId },
      include: { _count: { select: { values: true } } },
    });

    if (!definition || definition.companyId !== id) {
      return NextResponse.json(
        { error: "Metric definition not found" },
        { status: 404 }
      );
    }

    if (sameAsId) {
      if (sameAsId === metricId) {
        return NextResponse.json({ error: "Pick a different metric" }, { status: 400 });
      }
      const kept = await db.metricDefinition.findUnique({ where: { id: sameAsId }, select: { id: true, companyId: true } });
      if (!kept || kept.companyId !== id) {
        return NextResponse.json({ error: "That metric isn't on this company" }, { status: 400 });
      }
    }

    const key = metricNameKey(definition.name);
    const result = await db.$transaction(async (tx) => {
      let moved = 0;
      let dropped = 0;
      if (remember === "not_tracked" && key) {
        await tx.metricNameRule.upsert({
          where: { companyId_key: { companyId: id, key } },
          create: { companyId: id, key, name: definition.name, kind: RULE_KINDS.NOT_TRACKED, reason: RULE_REASONS.REMOVED, createdById: user!.id },
          update: { name: definition.name, kind: RULE_KINDS.NOT_TRACKED, definitionId: null, reason: RULE_REASONS.REMOVED, createdById: user!.id },
        });
      }
      if (remember === "same_as" && sameAsId) {
        // Names that meant the removed metric now mean the kept one (before the
        // delete would cascade them away).
        await tx.metricNameRule.updateMany({
          where: { companyId: id, kind: RULE_KINDS.SAME_AS, definitionId: metricId },
          data: { definitionId: sameAsId },
        });
        if (key) {
          await tx.metricNameRule.upsert({
            where: { companyId_key: { companyId: id, key } },
            create: { companyId: id, key, name: definition.name, kind: RULE_KINDS.SAME_AS, definitionId: sameAsId, reason: RULE_REASONS.REMOVED, createdById: user!.id },
            update: { name: definition.name, kind: RULE_KINDS.SAME_AS, definitionId: sameAsId, reason: RULE_REASONS.REMOVED, createdById: user!.id },
          });
        }
        // Q151 A: move figures onto the kept metric where that date is empty;
        // the rest go with the delete.
        const [removedValues, keptValues] = await Promise.all([
          tx.metricValue.findMany({ where: { metricDefinitionId: metricId }, select: { id: true, date: true }, orderBy: { createdAt: "desc" } }),
          tx.metricValue.findMany({ where: { metricDefinitionId: sameAsId }, select: { date: true } }),
        ]);
        const taken = new Set(keptValues.map((v) => ymd(v.date)));
        const movable: string[] = [];
        for (const v of removedValues) {
          const day = ymd(v.date);
          if (taken.has(day)) continue;
          taken.add(day); // newest figure per date wins
          movable.push(v.id);
        }
        if (movable.length) {
          await tx.metricValue.updateMany({ where: { id: { in: movable } }, data: { metricDefinitionId: sameAsId } });
        }
        moved = movable.length;
        dropped = removedValues.length - moved;
      }
      await tx.metricDefinition.delete({ where: { id: metricId } });
      return { moved, dropped };
    });

    await logAdminAction(user!, "METRIC_DEFINITION_DELETED", {
      targetType: "MetricDefinition",
      targetId: metricId,
      metadata: {
        companyId: id,
        name: definition.name,
        unit: definition.unit,
        valueCount: definition._count.values,
        remember,
        sameAsId,
        ...(remember === "same_as" ? { moved: result.moved, dropped: result.dropped } : {}),
      },
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("DELETE /api/companies/[id]/metrics/definitions/[metricId] error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
