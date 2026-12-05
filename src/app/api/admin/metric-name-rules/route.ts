export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth-guard";
import { logAdminAction } from "@/lib/audit";
import { FUNDRAISING_EXAMPLES, RULE_KINDS, RULE_REASONS, metricNameKey } from "@/lib/metric-names";
import { portfolioNameList } from "@/lib/metric-name-memory";
import { PORTCO_SENTENCES } from "@/lib/marge-tools/portco-contract";

/**
 * Part 46 (WS177). Settings → "Not tracked as metrics": the names Molly won't
 * create as metrics at any company. Admins only.
 *
 * GET    → { entries, builtIn }: portfolio rows, learned entries (a name removed
 *          as "not a metric" at two or more companies) and the fixed fundraising list.
 * POST   { name, kind?: "not_tracked" | "tracked" } → adds a name for every company,
 *          or ("tracked") "Track it again" for a learned entry. One portfolio row per
 *          name (JC-MN-F), kept unique here. Audited METRIC_NAME_RULE_ADDED.
 * DELETE ?id= → removes a portfolio row. Audited METRIC_NAME_RULE_REMOVED.
 */

const MAX_NAME = 200;

export async function GET() {
  try {
    const { error } = await requireAdmin();
    if (error) return error;

    const rows = await db.metricNameRule.findMany({
      where: { OR: [{ companyId: null }, { kind: RULE_KINDS.NOT_TRACKED, companyId: { not: null } }] },
      select: { id: true, companyId: true, key: true, name: true, kind: true, definitionId: true, reason: true, createdById: true, createdAt: true },
    });
    const list = portfolioNameList(rows);

    const userIds = [...new Set(list.map((e) => e.createdById).filter((v): v is string => !!v))];
    const users = userIds.length
      ? await db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, email: true } })
      : [];
    const who = new Map(users.map((u) => [u.id, u.name || u.email]));

    return NextResponse.json({
      entries: list.map((e) => ({
        id: e.id,
        key: e.key,
        name: e.name,
        scope: e.scope,
        companyCount: e.companyCount,
        addedBy: e.createdById ? who.get(e.createdById) ?? null : null,
        createdAt: e.createdAt.toISOString(),
      })),
      builtIn: { rule: PORTCO_SENTENCES.fundraisingRule, examples: FUNDRAISING_EXAMPLES },
    });
  } catch (err) {
    console.error("GET /api/admin/metric-name-rules error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { user, error } = await requireAdmin();
    if (error) return error;

    const body = (await request.json().catch(() => null)) as { name?: unknown; kind?: unknown } | null;
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const kindIn = body?.kind ?? "not_tracked";
    if (kindIn !== "not_tracked" && kindIn !== "tracked") {
      return NextResponse.json({ error: "Invalid kind" }, { status: 400 });
    }
    if (!name || name.length > MAX_NAME) {
      return NextResponse.json({ error: "Enter a name" }, { status: 400 });
    }
    const key = metricNameKey(name);
    if (!key) {
      return NextResponse.json({ error: "Enter a name with letters or numbers" }, { status: 400 });
    }
    const kind = kindIn === "tracked" ? RULE_KINDS.TRACKED : RULE_KINDS.NOT_TRACKED;

    const rule = await db.$transaction(async (tx) => {
      const existing = await tx.metricNameRule.findFirst({ where: { companyId: null, key } });
      const data = { name, kind, definitionId: null, reason: RULE_REASONS.MANUAL, createdById: user!.id };
      return existing
        ? tx.metricNameRule.update({ where: { id: existing.id }, data })
        : tx.metricNameRule.create({ data: { companyId: null, key, ...data } });
    });

    await logAdminAction(user!, "METRIC_NAME_RULE_ADDED", {
      targetType: "MetricNameRule",
      targetId: rule.id,
      metadata: { companyId: null, name: rule.name, key: rule.key, kind: rule.kind },
    });

    return NextResponse.json({ id: rule.id, key: rule.key, name: rule.name, kind: rule.kind }, { status: 201 });
  } catch (err) {
    console.error("POST /api/admin/metric-name-rules error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { user, error } = await requireAdmin();
    if (error) return error;

    const id = new URL(request.url).searchParams.get("id");
    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

    const rule = await db.metricNameRule.findUnique({ where: { id } });
    // Company rows are removed from the company's own Metrics tab, not here.
    if (!rule || rule.companyId !== null) {
      return NextResponse.json({ error: "Name not found" }, { status: 404 });
    }

    await db.metricNameRule.delete({ where: { id } });

    await logAdminAction(user!, "METRIC_NAME_RULE_REMOVED", {
      targetType: "MetricNameRule",
      targetId: id,
      metadata: { companyId: null, name: rule.name, key: rule.key, kind: rule.kind, definitionId: rule.definitionId },
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("DELETE /api/admin/metric-name-rules error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
