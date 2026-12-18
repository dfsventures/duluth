export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireCompanyAccess, requireCompanyWriteAccess } from "@/lib/auth-guard";
import { logAdminAction } from "@/lib/audit";
import { metricNameKey, RULE_KINDS } from "@/lib/metric-names";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { error } = await requireCompanyAccess(id);
    if (error) return error;

    const definitions = await db.metricDefinition.findMany({
      where: { companyId: id },
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json(definitions);
  } catch (err) {
    console.error("GET /api/companies/[id]/metrics error:", err);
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
    const { name, unit } = body;

    if (!name || typeof name !== "string" || name.trim().length === 0) {
      return NextResponse.json(
        { error: "Metric name is required" },
        { status: 400 }
      );
    }

    // Check for duplicate metric name within company
    const existing = await db.metricDefinition.findUnique({
      where: {
        companyId_name: {
          companyId: id,
          name: name.trim(),
        },
      },
    });

    if (existing) {
      return NextResponse.json(
        { error: "A metric with this name already exists for this company" },
        { status: 409 }
      );
    }

    const definition = await db.metricDefinition.create({
      data: {
        companyId: id,
        name: name.trim(),
        unit: unit || null,
      },
    });

    // Part 46 (WS173.4): adding a name by hand means "we track this", so a
    // remembered "not tracked" entry for it at this company is forgotten.
    const key = metricNameKey(definition.name);
    if (key) {
      await db.metricNameRule.deleteMany({
        where: { companyId: id, key, kind: RULE_KINDS.NOT_TRACKED },
      });
    }

    await logAdminAction(user!, "METRIC_DEFINITION_CREATED", {
      targetType: "MetricDefinition",
      targetId: definition.id,
      metadata: { companyId: id, definitionId: definition.id, name: definition.name, unit: definition.unit },
    });

    return NextResponse.json(definition, { status: 201 });
  } catch (err) {
    console.error("POST /api/companies/[id]/metrics error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
