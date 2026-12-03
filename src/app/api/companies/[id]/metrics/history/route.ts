export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireCompanyAccess } from "@/lib/auth-guard";
import { RULE_KINDS } from "@/lib/metric-names";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { user, error } = await requireCompanyAccess(id);
    if (error) return error;

    const definitions = await db.metricDefinition.findMany({
      where: { companyId: id },
      orderBy: { createdAt: "asc" },
      include: {
        values: {
          orderBy: { date: "desc" },
        },
      },
    });

    // Part 46 (WS176): admins also get each metric's other names ("Also
    // called"), from "It's the same as …" removals. Added field, admins only.
    if (!user!.roles.includes("ADMIN")) return NextResponse.json(definitions);
    const rules = definitions.length
      ? await db.metricNameRule.findMany({
          where: { companyId: id, kind: RULE_KINDS.SAME_AS, definitionId: { in: definitions.map((d) => d.id) } },
          select: { id: true, name: true, definitionId: true },
          orderBy: { name: "asc" },
        })
      : [];
    return NextResponse.json(
      definitions.map((d) => ({
        ...d,
        alsoCalled: rules.filter((r) => r.definitionId === d.id).map((r) => ({ id: r.id, name: r.name })),
      }))
    );
  } catch (err) {
    console.error("GET /api/companies/[id]/metrics/history error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
