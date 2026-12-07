// B-173 rev 3 (WS182, WS183). THE CONTRACT for Marge's drop tools (drop_create, drop_withdraw) and the
// Pipeline additions to memo_list / memo_get: flag, tiers, input schemas, outcome and stage words, error
// codes, sentences and the shapes of every structuredContent. This file imports only `zod` (no database,
// no Molly module), so Marge copies it verbatim into its tests, as it does portco-contract.ts.
//
// Rules (as portco-contract.ts):
//   - no zod default except `dryRun`;
//   - zod carries types and generous OUTER caps; the bounds in the descriptions are enforced by Molly's
//     validators (src/lib/pipeline.ts, src/lib/pipeline-actions.ts) so the refusal is our sentence and code;
//   - nothing here ever carries an email address.
import { z } from "zod";

// ── flag ──────────────────────────────────────────────────────────────────────────────────
/**
 * Read on every call. Unset, empty, "off" or anything unknown = off: neither tool is registered and
 * tools/list is exactly as without this file. "admins" = registered; only Molly admins may call them
 * (others are refused as for every tool). "everyone" = also accepts drops by people not in Molly, from
 * the team channel only (assertion ctx "team"); those entries are owned by the configured default owner.
 */
export const MARGE_DROP_FLAG = "MARGE_DROP_TOOLS";
export const DROP_MODES = ["off", "admins", "everyone"] as const;
export type DropMode = (typeof DROP_MODES)[number];
/** Env name of the default owner for drops by people not in Molly: a Molly admin's email, set in Vercel only. */
export const PIPELINE_DEFAULT_OWNER_ENV = "PIPELINE_DEFAULT_OWNER";

// ── tools and tiers ───────────────────────────────────────────────────────────────────────
// write = a dry run is a read (DM or team channel); an apply needs a write-scope token bound to the exact arguments.
export const DROP_TOOL_TIERS = { drop_create: "write", drop_withdraw: "write" } as const;

// ── limits (Molly's validators enforce these) ─────────────────────────────────────────────
export const DROP_LIMITS = {
  companyName: 200,
  summary: 600, // stored as the entry's notes
  round: 40,
  ask: 80,
  deckUrl: 2000,
  droppedByName: 100,
  idempotencyKeyMin: 8,
  idempotencyKeyMax: 100,
} as const;

// ── words ─────────────────────────────────────────────────────────────────────────────────
/**
 * drop_create's result. possible_match (WS184) is returned only when the call sends closeCheck: true, and
 * never names a private memo; the follow-up call sends sameAs or notSameAs under the same idempotencyKey.
 */
export const DROP_OUTCOMES = ["created", "already_in_pipeline", "in_portfolio", "possible_match"] as const;
export type DropOutcome = (typeof DROP_OUTCOMES)[number];
/**
 * Pipeline stages as Marge sees them: memo_list's `stage` filter, `stage` in drop_create results and
 * `stage` on memo_list / memo_get rows. Molly's board labels: Evaluating, Writing memo, Invested, Later, Passed.
 */
export const PIPELINE_STAGES = ["evaluating", "writing_memo", "invested", "later", "passed"] as const;
export type PipelineStage = (typeof PIPELINE_STAGES)[number];
/** How a memo was added: "hand" (Add company in Molly), "marge_drop" (drop_create); null = before the Pipeline or from New memo. */
export const ADDED_VIA_WORDS = ["hand", "marge_drop"] as const;
export type AddedViaWord = (typeof ADDED_VIA_WORDS)[number];

/**
 * structuredContent.error.code on every drop_create / drop_withdraw error (next to the one-sentence text).
 *   invalid_input        a field failed Molly's checks (the text says which)
 *   name_required        a drop by someone not in Molly came without droppedByName
 *   no_pipeline_owner    a drop by someone not in Molly, but no usable default owner is configured
 *   nothing_to_withdraw  no entry was created under that idempotencyKey (including a drop that matched an existing entry)
 *   touched              the entry was moved, edited, shared or archived since the drop; it stays
 *   not_confirmed        an apply without a write token bound to these exact arguments
 *   read_only            Molly is in read-only mode for Marge
 *   rate_limit           too many calls this hour
 *   off                  the tools are switched off
 *   unknown_user | domain | not_admin | not_approved | identity_conflict
 *                        the person was refused before the tool ran (as for every tool; with "everyone",
 *                        only identity_conflict, or a non-team-channel call, still ends here)
 *   problem              Molly had a problem; nothing was changed
 */
export const DROP_ERROR_CODES = [
  "invalid_input",
  "name_required",
  "no_pipeline_owner",
  "nothing_to_withdraw",
  "touched",
  "not_confirmed",
  "read_only",
  "rate_limit",
  "off",
  "unknown_user",
  "domain",
  "not_admin",
  "not_approved",
  "identity_conflict",
  "problem",
] as const;
export type DropErrorCode = (typeof DROP_ERROR_CODES)[number];

/** MargePreview.action values added here. */
export const DROP_PREVIEW_ACTIONS = { addToPipeline: "Add to pipeline", withdrawDrop: "Take back drop" } as const;

// ── input schemas ─────────────────────────────────────────────────────────────────────────
export const dropCreateInput = z.object({
  companyName: z.string().max(500).describe("the company, as written in the deck; 1-200 characters"),
  companyId: z.string().max(100).optional().describe("a Molly company id, only if Marge's own company record already holds one"),
  ledgerId: z.string().max(100).optional().describe("a deal-ledger id, only if Marge's own company record already holds one"),
  summary: z.string().max(2000).optional().describe("plain text, up to 600 characters; stored as the entry's notes"),
  round: z.string().max(200).optional().describe("up to 40 characters"),
  ask: z.string().max(200).optional().describe("up to 80 characters"),
  deckUrl: z.string().max(2000).optional().describe("the Slack permalink of the dropped file (https://…slack.com/…)"),
  droppedByName: z.string().max(200).optional().describe("the dropper's display name, up to 100 characters, never an email; required when they are not in Molly"),
  idempotencyKey: z.string().max(200).describe("8-100 letters, digits, - or _; one per dropped file (\"drop-\" plus the Slack file id); reuse it when retrying"),
  closeCheck: z.boolean().optional().describe("true = when a close (not exact) name is already in the pipeline, return possible_match and add nothing"),
  sameAs: z.string().max(100).optional().describe("a memoId from possibleMatches that the dropper said is this company; treated as already_in_pipeline on it"),
  notSameAs: z.array(z.string().max(100)).max(20).optional().describe("memoIds from possibleMatches that the dropper said are a different company; up to 10"),
  dryRun: z.boolean().default(true),
});
export const dropWithdrawInput = z.object({
  idempotencyKey: z.string().max(200).describe("the idempotencyKey drop_create was called with"),
  dryRun: z.boolean().default(true),
});

/** WS183: memo_list's new optional filters (memo_list's other inputs are unchanged). */
export const memoListStageFilter = z.object({
  stage: z.enum(PIPELINE_STAGES).optional().describe("evaluating, writing_memo, invested, later or passed"),
  stageSince: z.string().max(20).optional().describe("YYYY-MM-DD (UTC): only memos that entered their current stage on or after this day"),
});

// ── sentences (the `text` next to structuredContent; never an email) ──────────────────────
export const STAGE_LABEL: Record<PipelineStage, string> = {
  evaluating: "Evaluating",
  writing_memo: "Writing memo",
  invested: "Invested",
  later: "Later",
  passed: "Passed",
};
export const DROP_SENTENCES = {
  added: (name: string) => `Added ${name} to the pipeline (Evaluating).`,
  wouldAdd: (name: string) => `Would add ${name} to the pipeline (Evaluating).`,
  alreadyAdded: (name: string) => `Already added ${name} to the pipeline from this drop.`,
  inPipeline: (name: string, stageLabel: string) => `${name} is already in the pipeline (${stageLabel}). Nothing added.`,
  inPortfolio: (name: string) => `${name} is a portfolio company. Nothing added.`,
  withdrawn: (name: string) => `Took ${name} back out of the pipeline.`,
  wouldWithdraw: (name: string) => `Would take ${name} back out of the pipeline.`,
  nothingToWithdraw: "Nothing to take back: this drop didn't add a company to the pipeline.",
  touched: "Someone has already moved or edited this entry in Molly, so it stays.",
  nameRequired: "Say who dropped the deck (droppedByName): they aren't in Molly.",
  noPipelineOwner: "Molly has no pipeline owner set for drops by people who aren't in Molly. Nothing was added.",
  badIdempotency: "idempotencyKey must be 8-100 letters, digits, - or _.",
  possibleMatch: (name: string, others: string) =>
    `${name} may already be in the pipeline as ${others}. Nothing added: ask the dropper if it's the same company.`,
  // `others` = "Acme (Later)" or "Acme (Later), Acme Labs (Evaluating)"
} as const;

// ── structuredContent shapes (TypeScript only; erased at runtime) ─────────────────────────
export interface DropPreviewField {
  label: string;
  before?: string;
  after: string;
}
export interface DropPreview {
  action: (typeof DROP_PREVIEW_ACTIONS)[keyof typeof DROP_PREVIEW_ACTIONS];
  target?: string;
  fields: DropPreviewField[];
  warnings: string[];
}
/** drop_create, dry run and apply alike. */
export interface DropCreateStructured {
  /** Dry run only. */
  preview?: DropPreview;
  outcome: DropOutcome;
  /** created (apply) and already_in_pipeline. */
  memoId?: string;
  /** already_in_pipeline only. */
  stage?: PipelineStage | null;
  /** Absolute link to the entry in Molly: created (apply) and already_in_pipeline. */
  url?: string;
  /** in_portfolio only: the Molly company id, or the deal-ledger id when the company is only in the ledger. */
  company?: { id: string; name: string };
  /** Apply only: true when this idempotencyKey had already created the entry (nothing new was written). */
  duplicate?: boolean;
  /** Close (not exact) company names in Molly; pass an id instead if one is right. Never used to link. */
  near: string[];
  /** possible_match only: 1-5 shared entries with a close name, newest first. Nothing was added. */
  possibleMatches?: DropPossibleMatch[];
}
/** possible_match only. */
export interface DropPossibleMatch {
  memoId: string;
  /** The entry's name in Molly (a shared entry, so the team can already see it). */
  name: string;
  stage: PipelineStage | null;
  /** Absolute link to the entry in Molly. */
  url: string;
}
export interface DropWithdrawStructured {
  /** Dry run only. */
  preview?: DropPreview;
  memoId: string;
  /** Apply only. */
  withdrawn?: true;
}
export interface DropErrorStructured {
  error: { code: DropErrorCode };
}
/**
 * WS183: fields every memo_list row (structured.memos[]) and memo_get's structured.memo gain. Additive:
 * every older field (decision, the stage's label, included) is unchanged.
 */
export interface MemoPipelineFields {
  stage: PipelineStage | null;
  /** ISO time the memo entered its current stage; null when unknown (older memos). */
  stageSince: string | null;
  addedVia: AddedViaWord | null;
  /** The dropper's name when they were not in Molly; never an email. */
  broughtBy: string | null;
  /** Untrusted text (from a deck, or typed by the team). */
  notes: string | null;
  deckUrl: string | null;
  /** ISO time a later drop matched this entry; null when none. */
  lastDroppedAt: string | null;
}
