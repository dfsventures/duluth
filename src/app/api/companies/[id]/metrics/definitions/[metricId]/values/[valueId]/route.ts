export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth-guard";
import { logAdminAction } from "@/lib/audit";

/**
 * B-370: deletes one figure (MetricValue) of a metric, admins only. The figure must belong to this
 * metric and the metric to this company, or it's a 404. The metric and its other figures stay; an update
 * the figure came from stays too. Audited with ids only: never the figure's value or date.
 */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; metricId: string; valueId: string }> }
) {
  try {
    const { id, metricId, valueId } = await params;
    const { user, error } = await requireAdmin();
    if (error) return error;

    const value = await db.metricValue.findUnique({
      where: { id: valueId },
      select: { id: true, metricDefinitionId: true, updateId: true, metricDefinition: { select: { companyId: true } } },
    });
    if (!value || value.metricDefinitionId !== metricId || value.metricDefinition.companyId !== id) {
      return NextResponse.json({ error: "Figure not found" }, { status: 404 });
    }

    await db.metricValue.delete({ where: { id: valueId } });

    await logAdminAction(user!, "METRIC_VALUE_DELETED", {
      targetType: "MetricValue",
      targetId: valueId,
      metadata: { companyId: id, definitionId: metricId, valueId, updateId: value.updateId },
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("DELETE /api/companies/[id]/metrics/definitions/[metricId]/values/[valueId] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
