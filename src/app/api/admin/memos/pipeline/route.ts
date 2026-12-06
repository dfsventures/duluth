export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-guard";
import { addToPipeline } from "@/lib/pipeline-actions";
import { memoResponse, readObjectBody } from "@/lib/memo-route";

const str = (v: unknown) => (typeof v === "string" ? v : undefined);
const strOrNull = (v: unknown) => (typeof v === "string" ? v : v === null ? null : undefined);

// B-173 rev 3 (WS181.3): Add company. { companyName, companyId? | ledgerId?, source?, deckUrl?, notes?, notSameAs?, dryRun? }.
// Any approved admin; the caller owns the entry. A dry run reads only (the dialog's duplicate check).
// Answers 201 when an entry was created, 200 otherwise, with { outcome, memoId, duplicate, near }.
// WS184: always checks close names (possible_match), including the caller's own private memos (Q170 B);
// notSameAs lists the entries the dialog showed, so Add after the note means "a different company".
export async function POST(request: Request) {
  try {
    const { user, error } = await requireAdmin();
    if (error) return error;
    const body = await readObjectBody(request);
    if (!body) return NextResponse.json({ error: "Invalid body" }, { status: 400 });
    const dryRun = body.dryRun === true;
    // Hand-written allowlist (F95): addedVia, broughtByName, createKey, round and ask are not web inputs.
    const r = await addToPipeline(
      user!,
      user!,
      {
        companyName: str(body.companyName) ?? "",
        companyId: str(body.companyId),
        ledgerId: str(body.ledgerId),
        source: strOrNull(body.source),
        deckUrl: strOrNull(body.deckUrl),
        notes: strOrNull(body.notes),
        notSameAs: body.notSameAs === undefined || body.notSameAs === null ? undefined : (body.notSameAs as string[]),
        addedVia: "hand",
        closeCheck: true,
        ownPrivateFor: user!.id,
      },
      { dryRun }
    );
    return memoResponse(r, r.ok && !dryRun && r.value.outcome.kind === "created" && !r.value.duplicate ? 201 : 200);
  } catch (err) {
    console.error("POST /api/admin/memos/pipeline error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
