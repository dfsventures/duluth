export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireCompanyWriteAccess } from "@/lib/auth-guard";
import { checkRateLimit } from "@/lib/rate-limit";
import { margeMetricFilterEnabled } from "@/lib/marge-tools/tiers";
import { validateMetric } from "@/lib/founder-update-validate";
import { PORTCO_LIMITS as L, PORTCO_SENTENCES as S } from "@/lib/marge-tools/portco-contract";
import { recordFigures, textFiguresAllowed, NOT_AVAILABLE, type FigureInput } from "@/lib/text-figure-actions";

// Part 47 (WS186.4). "Record": writes the ticked figures, re-checked inside one transaction. No model call.
// Each item is rebuilt field by field (validateMetric is an allowlist); replaceValueId, via and origin from
// the browser are discarded.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const update = await db.update.findUnique({
      where: { id },
      select: { id: true, companyId: true, status: true, sentAt: true, source: true },
    });
    if (!update) return NextResponse.json({ error: "Update not found" }, { status: 404 });

    const { user, error } = await requireCompanyWriteAccess(update.companyId);
    if (error) return error;

    if (!textFiguresAllowed(user!, update)) {
      return NextResponse.json({ error: NOT_AVAILABLE }, { status: 403 });
    }
    if (!(await checkRateLimit("text-figures-record", user!.id, 60))) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }

    const body = await request.json().catch(() => null);
    const raw = body && typeof body === "object" ? (body as { figures?: unknown }).figures : undefined;
    if (!Array.isArray(raw)) return NextResponse.json({ error: S.badValue }, { status: 400 });
    if (raw.length > L.metricsMax) return NextResponse.json({ error: S.tooManyMetrics }, { status: 400 });

    const figures: FigureInput[] = [];
    for (const item of raw) {
      const v = validateMetric(item, { quoteRequired: false });
      if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
      const { definitionId, name, unit, value, date, quote } = v.value;
      figures.push({ definitionId, name, unit, value, date, quote });
    }
    if (!figures.length) return NextResponse.json({ written: 0, definitionsCreated: 0, skipped: [] });

    const isAdmin = user!.roles.includes("ADMIN");
    const result = await recordFigures(user!, isAdmin, update.id, figures, { metricFilter: margeMetricFilterEnabled(user!.email) });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json(result.value);
  } catch (err) {
    console.error("POST /api/updates/[id]/figures/record error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
