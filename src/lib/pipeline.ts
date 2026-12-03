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

export type PipelineOutcome =
  | { kind: "created" }
  | { kind: "already_in_pipeline"; memoId: string; stage: MemoDecision | null }
  | { kind: "in_portfolio"; company: { id: string; name: string } };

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
