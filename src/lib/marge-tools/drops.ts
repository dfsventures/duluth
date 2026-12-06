// B-173 rev 3 (WS182). Marge's drop tools: drop_create adds a dropped deck's company to the Pipeline
// (Evaluating), or says it is already in the pipeline or the portfolio; drop_withdraw takes back an
// untouched drop. Registered only while MARGE_DROP_TOOLS is "admins" or "everyone" (tiers.ts).
// Shapes, words and codes are the contract's (drop-contract.ts). Same form as memos.ts: every function
// is (input, principal, opts) => ToolOutput, and a dry run cannot write.
//
// The only write paths are addToPipeline (pipeline-actions.ts) and the conditional archive below. This
// file never creates a memo directly, never moves a stage and never changes visibility (a test pins it).
// No email address is ever returned, in text or in `structured`.
import crypto from "crypto";
import type { z } from "zod";
import { db } from "@/lib/db";
import { logAdminAction } from "@/lib/audit";
import { addToPipeline } from "@/lib/pipeline-actions";
import { PIPELINE_STAGE, validateCompanyName } from "@/lib/pipeline";
import { MEMO_DECISION_LABELS, validateIdempotencyKey, type MemoDecision } from "@/lib/memos";
import type { Principal } from "@/lib/marge-auth";
import { ToolError, memoUrl, type ToolOutput } from "@/lib/marge-tools/types";
import { previewOutput, type WriteOpts } from "@/lib/marge-tools/write";
import {
  DROP_PREVIEW_ACTIONS,
  DROP_SENTENCES,
  STAGE_LABEL,
  dropCreateInput,
  dropWithdrawInput,
  type DropCreateStructured,
  type DropErrorCode,
  type DropWithdrawStructured,
  type PipelineStage,
} from "@/lib/marge-tools/drop-contract";

export { dropCreateInput, dropWithdrawInput };

/** A relayed call (WS182.2): the dropper is not in Molly; the principal is the configured default owner. */
export type Relay = { emailHash: string };
export type DropOpts = WriteOpts & { relay?: Relay };

/** The stored stage as the contract's word (memo_list's filter words). */
export const STAGE_WORD: Record<MemoDecision, PipelineStage> = {
  IN_PROGRESS: "evaluating",
  MEMO: "writing_memo",
  INVESTED: "invested",
  LATER: "later",
  PASSED: "passed",
};
export const stageWord = (d: string | null | undefined): PipelineStage | null => (d ? STAGE_WORD[d as MemoDecision] ?? null : null);

const refuse = (text: string, code: DropErrorCode): never => {
  throw new ToolError(text, code);
};
const sha256 = (v: string) => crypto.createHash("sha256").update(v).digest("hex");

/** sha256("drop:" + who + ":" + key): who is the admin's id, or "relay:" + the dropper's email hash. */
function dropCreateKey(rawKey: unknown, p: Principal, relay: Relay | undefined): string {
  const key = validateIdempotencyKey(rawKey);
  if (!key.ok) refuse(DROP_SENTENCES.badIdempotency, "invalid_input");
  const who = relay ? `relay:${relay.emailHash}` : p.id;
  return sha256(`drop:${who}:${(key as { value: string }).value}`);
}

// ── drop_create ───────────────────────────────────────────────────────────────────────────
export async function dropCreate(input: z.infer<typeof dropCreateInput>, p: Principal, opts: DropOpts): Promise<ToolOutput> {
  const createKey = dropCreateKey(input.idempotencyKey, p, opts.relay);
  const droppedBy = typeof input.droppedByName === "string" ? input.droppedByName.trim() : "";
  if (opts.relay && !droppedBy) refuse(DROP_SENTENCES.nameRequired, "name_required");
  const name = validateCompanyName(input.companyName);
  if (!name.ok) refuse(name.error, "invalid_input");
  const companyName = (name as { value: string }).value;

  const r = await addToPipeline(
    p,
    p,
    {
      companyName,
      companyId: input.companyId,
      ledgerId: input.ledgerId,
      notes: input.summary ?? null,
      round: input.round ?? null,
      ask: input.ask ?? null,
      deckUrl: input.deckUrl ?? null,
      addedVia: "marge_drop",
      broughtByName: opts.relay ? droppedBy : null,
      createKey,
      // WS184. Never ownPrivateFor: drops never consider private memos (Q170).
      closeCheck: input.closeCheck,
      sameAs: input.sameAs ?? null,
      notSameAs: input.notSameAs,
    },
    { dryRun: opts.dryRun, via: opts.via }
  );
  if (!r.ok) return refuse(r.error, "invalid_input");
  const { outcome, memoId, duplicate, near } = r.value;

  const structured: DropCreateStructured = { outcome: outcome.kind, near };
  let text: string;
  let others = "";
  if (outcome.kind === "already_in_pipeline") {
    const stage = stageWord(outcome.stage);
    Object.assign(structured, { memoId: outcome.memoId, stage, url: memoUrl(outcome.memoId) });
    text = DROP_SENTENCES.inPipeline(companyName, stage ? STAGE_LABEL[stage] : "no stage");
  } else if (outcome.kind === "in_portfolio") {
    structured.company = { id: outcome.company.id, name: outcome.company.name };
    text = DROP_SENTENCES.inPortfolio(outcome.company.name);
  } else if (outcome.kind === "possible_match") {
    // WS184. Shared entries only (drops never pass ownPrivateFor); the filter is a second lock.
    const shared = outcome.matches.filter((m) => !m.private);
    structured.possibleMatches = shared.map((m) => ({ memoId: m.memoId, name: m.name, stage: stageWord(m.stage), url: memoUrl(m.memoId) }));
    others = structured.possibleMatches.map((m) => `${m.name} (${m.stage ? STAGE_LABEL[m.stage] : "no stage"})`).join(", ");
    text = DROP_SENTENCES.possibleMatch(companyName, others);
  } else if (memoId) {
    // created on apply, or (dry run or apply) this key already created it
    Object.assign(structured, { memoId, url: memoUrl(memoId) });
    text = duplicate ? DROP_SENTENCES.alreadyAdded(companyName) : DROP_SENTENCES.added(companyName);
  } else {
    text = DROP_SENTENCES.wouldAdd(companyName);
  }

  if (opts.dryRun) {
    const linked = !!(input.companyId || input.ledgerId);
    const fields = [
      { label: "Company", after: `${companyName}${linked ? " (linked)" : ""}` },
      { label: "Result", after: text },
    ];
    if (outcome.kind === "created" && !duplicate) {
      fields.push({ label: "Stage", after: MEMO_DECISION_LABELS[PIPELINE_STAGE] });
      fields.push({ label: "Owner", after: opts.relay ? "the pipeline's default owner" : "you" });
      if (opts.relay) fields.push({ label: "Brought by", after: droppedBy });
    }
    const warnings = near.length && !linked ? [`Close names in Molly: ${near.join(", ")}. Pass its id if one of them is this company.`] : [];
    // WS184. Placeholder wording (not in the plan), pending Joseph's OK.
    if (outcome.kind === "possible_match") warnings.push(`Close names in the pipeline: ${others}. Nothing is added until the dropper answers.`);
    const out = previewOutput({ action: DROP_PREVIEW_ACTIONS.addToPipeline, target: companyName, fields, warnings });
    return { ...out, structured: { ...structured, preview: out.structured.preview } };
  }
  return { text: structured.url ? `${text} ${structured.url}` : text, structured: { ...structured, duplicate }, count: 1 };
}

// ── drop_withdraw ─────────────────────────────────────────────────────────────────────────
/**
 * Only an untouched drop: created by drop_create under this key (by this dropper), not archived, still
 * Evaluating, memo version 1, every section version 1, no share link. Archived, not deleted.
 */
export async function dropWithdraw(input: z.infer<typeof dropWithdrawInput>, p: Principal, opts: DropOpts): Promise<ToolOutput> {
  const createKey = dropCreateKey(input.idempotencyKey, p, opts.relay);
  const memo = await db.memo.findUnique({
    where: { createKey },
    select: {
      id: true,
      title: true,
      addedVia: true,
      archivedAt: true,
      decision: true,
      version: true,
      sections: { select: { version: true } },
      _count: { select: { shareLinks: true } },
    },
  });
  if (!memo || memo.addedVia !== "marge_drop") return refuse(DROP_SENTENCES.nothingToWithdraw, "nothing_to_withdraw");
  const untouched =
    !memo.archivedAt && memo.decision === PIPELINE_STAGE && memo.version === 1 && memo.sections.every((s) => s.version === 1) && memo._count.shareLinks === 0;
  if (!untouched) return refuse(DROP_SENTENCES.touched, "touched");

  if (opts.dryRun) {
    const out = previewOutput({
      action: DROP_PREVIEW_ACTIONS.withdrawDrop,
      target: memo.title,
      fields: [{ label: "Pipeline", before: MEMO_DECISION_LABELS[PIPELINE_STAGE], after: "Taken out (archived)" }],
      warnings: [],
    });
    const structured: DropWithdrawStructured = { preview: out.structured.preview as DropWithdrawStructured["preview"], memoId: memo.id };
    return { ...out, text: `${DROP_SENTENCES.wouldWithdraw(memo.title)}\n${out.text}`, structured: { ...structured } };
  }

  // Conditional, so a move or an edit that lands after the check above still wins.
  const r = await db.memo.updateMany({
    where: { id: memo.id, archivedAt: null, decision: PIPELINE_STAGE, version: 1 },
    data: { archivedAt: new Date() },
  });
  if (r.count === 0) return refuse(DROP_SENTENCES.touched, "touched");
  await logAdminAction(p, "PIPELINE_WITHDRAWN", {
    targetType: "Memo",
    targetId: memo.id,
    metadata: { memoId: memo.id, relayed: !!opts.relay, ...(opts.via ? { via: opts.via.via, margeActionId: opts.via.margeActionId } : {}) },
  });
  const structured: DropWithdrawStructured = { memoId: memo.id, withdrawn: true };
  return { text: DROP_SENTENCES.withdrawn(memo.title), structured: { ...structured }, count: 1 };
}
