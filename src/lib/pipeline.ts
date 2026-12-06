// B-173 rev 3 (WS180). The pipeline: rules shared by the Add company dialog, Marge's drop tools and the board. Pure.
import { MEMO_DECISION_LABELS, MEMO_LIMITS, type MemoDecision, type Validated } from "@/lib/memos";

export const PIPELINE_STAGE = "IN_PROGRESS" as const; // decision 1: entries start in Evaluating
export const ADDED_VIA = ["hand", "marge_drop"] as const;
export type AddedVia = (typeof ADDED_VIA)[number];
export const PIPELINE_LIMITS = { companyName: 200, notes: 1_000, dropSummary: 600, broughtByName: 100, url: MEMO_LIMITS.url, maxAgeDays: 365 } as const;
export const PIPELINE_ERRORS = {
  companyName: "A company name of 1-200 characters is required.",
  notes: "Notes are plain text, up to 1,000 characters.",
  deckUrl: "The deck link must start with https://.",
  slackDeckUrl: "The deck link must be a Slack link (https://…slack.com/…).",
  bothCompanies: "Give a company id or a deal-ledger id, not both.",
} as const;

/** WS184: a Pipeline entry whose name is close to (or, for the hand-add caller's own private memo, equal to) the new name. */
export type PossibleMatch = { memoId: string; name: string; stage: MemoDecision | null; private?: true };

export type PipelineOutcome =
  | { kind: "created" }
  | { kind: "already_in_pipeline"; memoId: string; stage: MemoDecision | null }
  | { kind: "in_portfolio"; company: { id: string; name: string } }
  | { kind: "possible_match"; matches: PossibleMatch[] };

/** WS184 (JC-PL-O, JC-PL-R): `notSameAs` holds at most this many entry ids; at most this many close entries are returned. */
export const PIPELINE_CLOSE_LIMITS = { notSameAs: 10, matches: 5, id: 100 } as const;

const foldMarks = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "");

/**
 * WS184 (Q173 A). The exact-match comparison key: the normalised name (normalizeCompanyName: lower case,
 * punctuation gone, one legal suffix dropped), then NFKD with combining marks stripped, lower case, and
 * everything that isn't a letter or digit removed. So "Acme X", "AcmeX" and "Acme-X" are one company, and an
 * accented spelling equals the plain one. Empty for a name with no letters or digits.
 */
export function companyNameKey(normalised: string): string {
  return foldMarks(normalised).toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

/** Q169 A. Descriptor words that never make two names "the same company" on their own (JC-PL-Q). */
export const PIPELINE_COMMON_WORDS = new Set([
  "the", "a", "an", "and", "of", "my", "go", "get", "open", "smart", "first", "one", "new", "true",
  "protocol", "labs", "lab", "ai", "app", "apps", "hq", "io", "tech", "technologies", "technology",
  "finance", "financial", "fintech", "capital", "pay", "payments", "money", "bank", "credit",
  "group", "holdings", "network", "networks", "systems", "solutions", "digital", "global", "health",
  "africa", "markets", "ventures", "studio", "platform", "data", "cloud",
]);
const distinctive = (w: string) => w.length >= 3 && !PIPELINE_COMMON_WORDS.has(w);

/**
 * Close, not equal: Q169 A. Both inputs are already normalizeCompanyName'd. (1) the same apart from common
 * descriptor words ("acme protocol" / "acme"), or (2) the same distinctive first word ("acme protocol" /
 * "acme labs"). Names that differ only in spaces, punctuation or accents are EXACT (Q173 A), so never close.
 */
export function namesClose(a: string, b: string): boolean {
  if (!a || !b) return false;
  const ka = companyNameKey(a);
  if (!ka || ka === companyNameKey(b)) return false;
  const A = foldMarks(a).split(" ").filter(Boolean);
  const B = foldMarks(b).split(" ").filter(Boolean);
  const core = (ws: string[]) => ws.filter((w) => !PIPELINE_COMMON_WORDS.has(w)).join(" ");
  const coreA = core(A);
  if (coreA && coreA === core(B)) return true; // 1. descriptors
  return !!A[0] && distinctive(A[0]) && A[0] === B[0]; // 2. distinctive first word
}

const bad = (error: string): { ok: false; error: string } => ({ ok: false, error });

/** A plain https link, no whitespace, within the URL cap. */
export function validateDeckUrl(raw: unknown): Validated<string | null> {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  if (typeof raw !== "string") return bad(PIPELINE_ERRORS.deckUrl);
  const v = raw.trim();
  if (!v) return { ok: true, value: null };
  if (v.length > PIPELINE_LIMITS.url || /\s/.test(v) || !/^https:\/\//i.test(v)) return bad(PIPELINE_ERRORS.deckUrl);
  try {
    if (new URL(v).protocol !== "https:") return bad(PIPELINE_ERRORS.deckUrl);
  } catch {
    return bad(PIPELINE_ERRORS.deckUrl);
  }
  return { ok: true, value: v };
}

/** rev 2 JC-FN-C, unchanged: https on slack.com or a subdomain of it. */
export function isSlackLink(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    return host === "slack.com" || host.endsWith(".slack.com");
  } catch {
    return false;
  }
}

// C0/C1 control characters except the line feed; CR and tabs are folded first.
// eslint-disable-next-line no-control-regex
const NOTE_CONTROL_RE = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/g;
// The Unicode line and paragraph separators, by code point so the file holds no raw separator (as memos.ts).
export const SEPARATOR_RE = new RegExp(`[${String.fromCharCode(0x2028)}${String.fromCharCode(0x2029)}]`, "g");

/** Plain text: trimmed, CRLF folded, control characters (but \n) removed, runs of blank lines collapsed to one. Empty is null. */
export function cleanNotes(raw: unknown, max: number = PIPELINE_LIMITS.notes): Validated<string | null> {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  if (typeof raw !== "string") return bad(PIPELINE_ERRORS.notes);
  const v = raw
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, " ")
    .replace(NOTE_CONTROL_RE, "")
    .replace(SEPARATOR_RE, "\n")
    .split("\n")
    .map((l) => l.replace(/\s+$/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!v) return { ok: true, value: null };
  if (v.length > max) return bad(PIPELINE_ERRORS.notes);
  return { ok: true, value: v };
}

/** A company name as typed: trimmed, one line, 1-200 characters. */
export function validateCompanyName(raw: unknown): Validated<string> {
  const v = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  return !v || v.length > PIPELINE_LIMITS.companyName ? bad(PIPELINE_ERRORS.companyName) : { ok: true, value: v };
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** "3 wk in Evaluating"; null when decisionAt is null. Same steps as boardTime (memo-board.ts:71): hours, days to 14, weeks, then months. */
export function timeInStage(decisionAt: string | null, decision: MemoDecision | null, now = new Date()): string | null {
  if (!decisionAt || !decision) return null;
  const then = new Date(decisionAt).getTime();
  if (!Number.isFinite(then)) return null;
  const ms = Math.max(0, now.getTime() - then);
  let span: string;
  if (ms < DAY) span = ms < HOUR ? "<1 h" : `${Math.floor(ms / HOUR)} h`;
  else if (ms < 14 * DAY) span = `${Math.floor(ms / DAY)} d`;
  else if (ms < 60 * DAY) span = `${Math.floor(ms / (7 * DAY))} wk`;
  else span = `${Math.floor(ms / (30 * DAY))} mo`;
  return `${span} in ${MEMO_DECISION_LABELS[decision]}`;
}

/**
 * WS180.5. The backfill's rule: the newest MEMO_DECISION_CHANGED audit row for this memo whose `to`
 * equals its current stage gives the time; otherwise null (no time rather than a wrong one).
 */
export function decisionAtFromAudit(
  memo: { id: string; decision: string | null },
  rows: readonly { targetId: string | null; metadata: unknown; createdAt: Date }[]
): Date | null {
  if (!memo.decision) return null;
  let best: Date | null = null;
  for (const r of rows) {
    if (r.targetId !== memo.id) continue;
    const meta = r.metadata && typeof r.metadata === "object" ? (r.metadata as Record<string, unknown>) : null;
    if (!meta || meta.to !== memo.decision) continue;
    if (!best || r.createdAt > best) best = r.createdAt;
  }
  return best;
}

/** WS181.4: a memo shows the light card's lines only when it has a pipeline field, so older memos look as before. */
export const hasPipelineFields = (m: {
  addedVia: string | null;
  notes: string | null;
  deckUrl: string | null;
  decisionAt: string | null;
  broughtByName: string | null;
  lastDroppedAt: string | null;
}) => !!(m.addedVia || m.notes || m.deckUrl || m.decisionAt || m.broughtByName || m.lastDroppedAt);

/** Q166: "Dropped again" shows only when the last drop came after the entry entered its stage (or the stage time is unknown). */
export function droppedAgain(m: { lastDroppedAt: string | null; decisionAt: string | null }): boolean {
  if (!m.lastDroppedAt) return false;
  return !m.decisionAt || m.lastDroppedAt > m.decisionAt;
}
