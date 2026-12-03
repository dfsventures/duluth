// B-173 rev 3 (WS180). The one "add to pipeline" write, shared by the Add company dialog
// (POST /api/admin/memos/pipeline) and, later, Marge's drop_create (WS182).
// A pipeline entry is a memo row: shared with the team, in Evaluating, no text (JC-PL-A, JC-PL-B).
// Names are used only to REFUSE a duplicate, never to link a new entry (F204).
// Audit metadata carries ids, flags and outcomes; NEVER a company name, notes or a link.
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { logAdminAction } from "@/lib/audit";
import type { Actor, Via } from "@/lib/board-actions";
import { currentTemplate } from "@/lib/memo-template";
import { MEMO_MESSAGES, loadCompany, loadLinkCandidates, loadPortfolioCompany, sectionCreateData, type MemoResult } from "@/lib/memo-actions";
import {
  MEMO_ERRORS,
  MEMO_SOURCES,
  matchMemoCompany,
  memoForCompanyWhere,
  memoUnlinkedWhere,
  validateMemoAsk,
  validateMemoRound,
  type LinkCandidate,
  type MemoDecision,
  type MemoSource,
} from "@/lib/memos";
import { normalizeCompanyName } from "@/lib/portco-match";
import {
  PIPELINE_ERRORS,
  PIPELINE_LIMITS,
  PIPELINE_STAGE,
  SEPARATOR_RE,
  cleanNotes,
  isSlackLink,
  validateCompanyName,
  validateDeckUrl,
  type AddedVia,
  type PipelineOutcome,
} from "@/lib/pipeline";

export type LinkTarget = LinkCandidate;

const fail = (status: 400 | 403 | 404 | 409, error: string) => ({ ok: false as const, status, error });
const viaMeta = (v?: Via) => (v ? { via: v.via, margeActionId: v.margeActionId } : {});

export interface PipelineMatch {
  outcome: PipelineOutcome;
  target: LinkTarget | null;
  near: string[];
  /** A given company id or ledger id is not in Molly. */
  badId?: true;
  /** The matched entry's updatedAt, so a drop marker can keep it (internal). */
  matchedUpdatedAt?: Date;
}

/** Is the target in the portfolio? A Company in stage ACTIVE, or a deal-ledger row (its own or the Company's) with at least one deal. */
async function portfolioCompanyFor(target: LinkTarget): Promise<{ id: string; name: string } | null> {
  if (target.kind === "company") {
    const c = await db.company.findFirst({ where: { id: target.id }, select: { id: true, name: true, stage: true } });
    if (c?.stage === "ACTIVE") return { id: c.id, name: c.name };
    const row = await db.portfolioCompany.findFirst({ where: { companyId: target.id }, select: { _count: { select: { deals: true } } } });
    return row && row._count.deals > 0 ? { id: target.id, name: target.name } : null;
  }
  const row = await db.portfolioCompany.findUnique({ where: { id: target.id }, select: { _count: { select: { deals: true } } } });
  return row && row._count.deals > 0 ? { id: target.id, name: target.name } : null;
}

/** "Matching" in docs/PLAN-memo-funnel.md: target, portfolio, already in the pipeline, else created. Reads only. */
export async function findPipelineMatch(name: string, ids: { companyId?: string; ledgerId?: string }): Promise<PipelineMatch> {
  const { companies, ledger } = await loadLinkCandidates();
  const match = matchMemoCompany(name, companies, ledger);
  const near = match.near.map((n) => n.name);

  // 1. Target: the id if given (a ledger row with a usable Company means that Company, JC-ML-B), else one exact match.
  let target: LinkTarget | null = null;
  if (ids.companyId) {
    const c = await loadCompany(ids.companyId);
    if (!c) return { outcome: { kind: "created" }, target: null, near, badId: true };
    target = { kind: "company", id: c.id, name: c.name };
  } else if (ids.ledgerId) {
    const row = await loadPortfolioCompany(ids.ledgerId);
    if (!row) return { outcome: { kind: "created" }, target: null, near, badId: true };
    const c = row.companyId ? await loadCompany(row.companyId) : null;
    target = c ? { kind: "company", id: c.id, name: c.name } : { kind: "ledger", id: row.id, name: row.name };
  } else {
    target = match.confident;
  }

  // 2. Portfolio.
  if (target) {
    const p = await portfolioCompanyFor(target);
    if (p) return { outcome: { kind: "in_portfolio", company: p }, target, near };
  }

  // 3. Already in the pipeline: a shared, live memo in any stage. Private memos never match.
  const select = { id: true, decision: true, updatedAt: true, title: true, companyNamePending: true } as const;
  type Found = { id: string; decision: string | null; updatedAt: Date };
  const live = { visibility: "TEAM", archivedAt: null } as const;
  /** Shared memos (within `where`) whose normalised pending name or title equals one of `names`. */
  const byName = async (names: string[], where: Prisma.MemoWhereInput): Promise<Found[]> => {
    const wanted = new Set(names.map((n) => normalizeCompanyName(n)).filter(Boolean));
    if (!wanted.size) return [];
    const rows = await db.memo.findMany({ where: { ...live, ...where }, select, orderBy: { updatedAt: "desc" } });
    return rows.filter((r) => wanted.has(normalizeCompanyName(r.companyNamePending ?? "")) || wanted.has(normalizeCompanyName(r.title)));
  };
  const newest = (rows: (Found | null)[]): Found | null =>
    rows.filter((r): r is Found => !!r).sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0] ?? null;
  let found: Found | null;
  if (target) {
    const onTarget = await db.memo.findFirst({
      where: { ...live, ...(target.kind === "company" ? memoForCompanyWhere(target.id) : { portfolioCompanyId: target.id }) },
      select,
      orderBy: { updatedAt: "desc" },
    });
    // WS182 fix (gap noted in 4adac6f): an id-matched drop must also catch a shared entry with NO company
    // link whose name matches exactly (a hand-add typed before the company was in Molly). Linked memos on
    // other companies are not matched by name.
    const unlinked = await byName([name, target.name], memoUnlinkedWhere);
    found = newest([onTarget, ...unlinked]);
  } else {
    found = newest(await byName([name], {}));
  }
  if (found) {
    return {
      outcome: { kind: "already_in_pipeline", memoId: found.id, stage: (found.decision as MemoDecision | null) ?? null },
      target,
      near,
      matchedUpdatedAt: found.updatedAt,
    };
  }
  return { outcome: { kind: "created" }, target, near };
}

export interface PipelineInput {
  companyName: string;
  companyId?: string;
  ledgerId?: string;
  source?: MemoSource | string | null;
  notes?: string | null;
  deckUrl?: string | null;
  round?: string | null;
  ask?: string | null;
  addedVia: AddedVia;
  broughtByName?: string | null;
  /** The stored createKey, already hashed by the caller (WS182: sha256 of "drop:" + who + ":" + Marge's idempotencyKey). */
  createKey?: string | null;
}

export interface PipelineResult {
  outcome: PipelineOutcome;
  memoId: string | null;
  duplicate: boolean;
  near: string[];
}

// eslint-disable-next-line no-control-regex
const NAME_CONTROL_RE = /[\u0000-\u001F\u007F-\u009F]/g;
function cleanBroughtBy(raw: unknown): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  if (typeof raw !== "string") return { ok: false, error: "The name must be text." };
  const v = raw.replace(NAME_CONTROL_RE, " ").replace(SEPARATOR_RE, " ").replace(/\s+/g, " ").trim();
  if (!v) return { ok: true, value: null };
  if (v.length > PIPELINE_LIMITS.broughtByName) return { ok: false, error: "A name is limited to 100 characters." };
  if (v.includes("@")) return { ok: false, error: "Give a name, not an email address." };
  return { ok: true, value: v };
}

/**
 * Hand-add (route) and drop_create (Marge). Owner is `owner`; audit actor is `actor`.
 * A dry run reads only. Apply: a repeat createKey returns the first entry; `already_in_pipeline`
 * from a drop marks `lastDroppedAt` (no version bump, updatedAt kept); `in_portfolio` writes nothing;
 * `created` makes one TEAM memo in Evaluating with the template's empty sections.
 */
export async function addToPipeline(
  actor: Actor,
  owner: { id: string },
  input: PipelineInput,
  opts: { dryRun: boolean; via?: Via }
): Promise<MemoResult<PipelineResult>> {
  const name = validateCompanyName(input.companyName);
  if (!name.ok) return fail(400, name.error);
  const companyId = typeof input.companyId === "string" && input.companyId.trim() ? input.companyId.trim() : undefined;
  const ledgerId = typeof input.ledgerId === "string" && input.ledgerId.trim() ? input.ledgerId.trim() : undefined;
  if (companyId && ledgerId) return fail(400, PIPELINE_ERRORS.bothCompanies);

  let source: MemoSource | null = null;
  if (input.source !== undefined && input.source !== null && input.source !== "") {
    if (!(MEMO_SOURCES as readonly unknown[]).includes(input.source)) return fail(400, MEMO_ERRORS.badSource);
    source = input.source as MemoSource;
  }
  const drop = input.addedVia === "marge_drop";
  const notes = cleanNotes(input.notes, drop ? PIPELINE_LIMITS.dropSummary : PIPELINE_LIMITS.notes);
  if (!notes.ok) return fail(400, notes.error);
  const deckUrl = validateDeckUrl(input.deckUrl);
  if (!deckUrl.ok) return fail(400, deckUrl.error);
  if (drop && deckUrl.value && !isSlackLink(deckUrl.value)) return fail(400, PIPELINE_ERRORS.slackDeckUrl); // JC-PL-H
  const round = validateMemoRound(input.round);
  if (!round.ok) return fail(400, round.error);
  const ask = validateMemoAsk(input.ask);
  if (!ask.ok) return fail(400, ask.error);
  const broughtBy = cleanBroughtBy(input.broughtByName);
  if (!broughtBy.ok) return fail(400, broughtBy.error);

  let createKey: string | null = null;
  if (input.createKey !== undefined && input.createKey !== null) {
    if (!/^[0-9a-f]{64}$/.test(input.createKey)) return fail(400, "createKey must be a sha256 hex digest.");
    createKey = input.createKey;
    const existing = await db.memo.findUnique({ where: { createKey }, select: { id: true, ownerId: true } });
    if (existing && existing.ownerId === owner.id) {
      return { ok: true, value: { outcome: { kind: "created" }, memoId: existing.id, duplicate: true, near: [] } };
    }
  }

  const match = await findPipelineMatch(name.value, { companyId, ledgerId });
  if (match.badId) return fail(400, MEMO_MESSAGES.noCompany);
  const { outcome, target, near } = match;

  if (outcome.kind !== "created") {
    const memoId = outcome.kind === "already_in_pipeline" ? outcome.memoId : null;
    if (opts.dryRun) return { ok: true, value: { outcome, memoId, duplicate: false, near } };
    if (outcome.kind === "already_in_pipeline" && drop) {
      // Q166: a marker, not an edit. No version bump, and updatedAt is kept so the list order stays honest.
      await db.memo.update({
        where: { id: outcome.memoId },
        data: { lastDroppedAt: new Date(), ...(match.matchedUpdatedAt ? { updatedAt: match.matchedUpdatedAt } : {}) },
      });
    }
    await logAdminAction(actor, "PIPELINE_MATCHED", {
      targetType: "Memo",
      targetId: memoId ?? undefined,
      metadata: { memoId, outcome: outcome.kind, addedVia: input.addedVia, ...viaMeta(opts.via) },
    });
    return { ok: true, value: { outcome, memoId, duplicate: false, near } };
  }

  if (opts.dryRun) return { ok: true, value: { outcome, memoId: null, duplicate: false, near } };

  // F204: link only from a given id, never from a name match.
  const linked = companyId || ledgerId ? target : null;
  const template = await currentTemplate();
  const shareDefault = new Map(template.sections.map((s) => [s.key, s.shareByDefault]));
  const sections = template.sections.map((s) => ({ key: s.key, title: s.title, markdown: "", citations: [] }));
  const data = {
    title: name.value,
    companyId: linked?.kind === "company" ? linked.id : null,
    portfolioCompanyId: linked?.kind === "ledger" ? linked.id : null,
    companyNamePending: linked ? null : name.value,
    ownerId: owner.id,
    visibility: "TEAM",
    decision: PIPELINE_STAGE,
    decisionAt: new Date(),
    addedVia: input.addedVia,
    broughtByName: broughtBy.value,
    draftedByMarge: !!opts.via,
    source,
    notes: notes.value,
    deckUrl: deckUrl.value,
    round: round.value,
    ask: ask.value,
    templateVersion: template.version,
    createKey,
    sections: { create: sectionCreateData(sections, shareDefault, owner.id, opts.via) },
  };

  let memo: { id: string };
  try {
    memo = await db.memo.create({ data, select: { id: true } });
  } catch (err) {
    // Two identical adds raced past the check above: the unique createKey decides, the loser returns the winner.
    if (createKey && (err as { code?: string })?.code === "P2002") {
      const winner = await db.memo.findUnique({ where: { createKey }, select: { id: true, ownerId: true } });
      if (winner && winner.ownerId === owner.id) return { ok: true, value: { outcome, memoId: winner.id, duplicate: true, near } };
    }
    throw err;
  }

  await logAdminAction(actor, "PIPELINE_ADDED", {
    targetType: "Memo",
    targetId: memo.id,
    metadata: { memoId: memo.id, addedVia: input.addedVia, linked: !!linked, hasDeck: !!deckUrl.value, ...viaMeta(opts.via) },
  });
  return { ok: true, value: { outcome, memoId: memo.id, duplicate: false, near } };
}
