export const dynamic = "force-dynamic";
export const maxDuration = 60;
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireCompanyWriteAccess } from "@/lib/auth-guard";
import { checkRateLimit } from "@/lib/rate-limit";
import { logAdminAction } from "@/lib/audit";
import { margeMetricFilterEnabled } from "@/lib/marge-tools/tiers";
import { readTextFigures, TextFiguresError } from "@/lib/text-figures";
import { defaultFigureDate, previewFigures, textFiguresAllowed, NOT_AVAILABLE } from "@/lib/text-figure-actions";

// Part 47 (WS186.3). "Find": reads the stored update's text with Claude and returns each figure with what
// would happen to it. Takes only the update id (JC-TF-F). Writes nothing but the audit row and rate counter.

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const update = await db.update.findUnique({
      where: { id },
      select: { id: true, companyId: true, status: true, sentAt: true, createdAt: true, period: true, body: true, source: true },
    });
    if (!update) return NextResponse.json({ error: "Update not found" }, { status: 404 });

    const { user, error } = await requireCompanyWriteAccess(update.companyId);
    if (error) return error;

    if (!textFiguresAllowed(user!, update)) {
      return NextResponse.json({ error: NOT_AVAILABLE }, { status: 403 });
    }

    const limits = await Promise.all([
      checkRateLimit("text-figures-user", user!.id, 20),
      checkRateLimit("text-figures-update", update.id, 5),
      checkRateLimit("text-figures", "global", 60),
    ]);
    if (limits.some((ok) => !ok)) return NextResponse.json({ error: "rate_limited" }, { status: 429 });

    const knownMetrics = await db.metricDefinition.findMany({
      where: { companyId: update.companyId },
      select: { name: true, unit: true },
    });

    let read: Awaited<ReturnType<typeof readTextFigures>>;
    try {
      read = await readTextFigures({
        updateBodyHtml: update.body,
        knownMetrics,
        period: update.period,
        updateDate: defaultFigureDate(update),
      });
    } catch (e) {
      if (e instanceof TextFiguresError) {
        if (e.code === "unavailable") return NextResponse.json({ error: "unavailable" }, { status: 503 });
        console.error(`POST /api/updates/[id]/figures: ${e.code}`);
        return NextResponse.json({ error: "read_failed" }, { status: 502 });
      }
      throw e;
    }

    const figures = await previewFigures(db, update, read.figures, { metricFilter: margeMetricFilterEnabled(user!.email) });

    await logAdminAction(user!, "UPDATE_FIGURES_READ", {
      targetType: "Update",
      targetId: update.id,
      metadata: {
        companyId: update.companyId,
        updateId: update.id,
        found: figures.length,
        inputTokens: read.usage?.inputTokens ?? 0,
        outputTokens: read.usage?.outputTokens ?? 0,
      },
    });
    console.info(
      `text-figures: update ${update.id} found ${figures.length} (tokens in ${read.usage?.inputTokens ?? 0}, out ${read.usage?.outputTokens ?? 0})`
    );

    return NextResponse.json({ figures });
  } catch (err) {
    console.error("POST /api/updates/[id]/figures error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
