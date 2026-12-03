export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth-guard";
import { logAdminAction } from "@/lib/audit";

/**
 * Part 46 (WS176). Forget one of this company's remembered names, for example
 * the "Also called: Monthly revenue" line under a metric on the admin Metrics
 * tab. The next email with that name is treated as a new name again. Admins
 * only; audited as METRIC_NAME_RULE_REMOVED.
 */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; ruleId: string }> }
) {
  try {
    const { id, ruleId } = await params;
    const { user, error } = await requireAdmin();
    if (error) return error;

    const rule = await db.metricNameRule.findUnique({ where: { id: ruleId } });
    // Portfolio-wide rows (companyId null) are not this route's to remove.
    if (!rule || rule.companyId !== id) {
      return NextResponse.json({ error: "Name not found" }, { status: 404 });
    }

    await db.metricNameRule.delete({ where: { id: ruleId } });

    await logAdminAction(user!, "METRIC_NAME_RULE_REMOVED", {
      targetType: "MetricNameRule",
      targetId: ruleId,
      metadata: { companyId: id, name: rule.name, key: rule.key, kind: rule.kind, definitionId: rule.definitionId },
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("DELETE /api/companies/[id]/metrics/name-rules/[ruleId] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
