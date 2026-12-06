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
  PIPELINE_CLOSE_LIMITS,
  SEPARATOR_RE,
  cleanNotes,
  companyNameKey,
  isSlackLink,
  namesClose,
  validateCompanyName,
  validateDeckUrl,
  type AddedVia,
  type PipelineOutcome,
  type PossibleMatch,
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

export interface PipelineMatchOpts {
  /** WS184: return possible_match for a close (not exact) name instead of created. */
  closeCheck?: boolean;
  /** WS184: entry ids a person said are a different company; never returned as close. */
  notSameAs?: string[];
  /** WS184 (Q170 B): also consider this user's own private memos (the Add company dialog only, never drops). */
  ownPrivateFor?: string;
}

/** "Matching" in docs/PLAN-memo-funnel.md: target, portfolio, already in the pipeline, close (WS184, opt-in), else created. Reads only. */
export async function findPipelineMatch(
  name: string,
  ids: { companyId?: string; ledgerId?: string },
  opts: PipelineMatchOpts = {}
): Promise<PipelineMatch> {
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

  // 3. Already in the pipeline: a shared, live memo in any stage. Private memos never match exactly.
  const select = { id: true, decision: true, updatedAt: true, title: true, companyNamePending: true, visibility: true } as const;
  type Found = { id: string; decision: string | null; updatedAt: Date; title: string; companyNamePending: string | null; visibility: string };
  const live = { visibility: "TEAM", archivedAt: null } as const;
  const byNewest = (a: Found, b: Found) => b.updatedAt.getTime() - a.updatedAt.getTime();
  const newest = (rows: (Found | null)[]): Found | null => rows.filter((r): r is Found => !!r).sort(byNewest)[0] ?? null;

  // WS184: one read of the live memos a name may match (shared ones, plus the hand-add caller's own private
  // ones when `ownPrivateFor` is set) feeds both the exact test and the close test. With an id, only memos
  // with no company link are matched by name (WS182 fix, gap noted in 4adac6f): a hand-add typed before the
  // company was in Molly; linked memos on other companies are not matched by name.
  const wantedNames = (target ? [name, target.name] : [name]).map((n) => normalizeCompanyName(n)).filter(Boolean);
  const wantedKeys = new Set(wantedNames.map(companyNameKey).filter(Boolean));
  const visible: Prisma.MemoWhereInput[] = [{ visibility: "TEAM" }];
  if (opts.ownPrivateFor) visible.push({ visibility: "PRIVATE", ownerId: opts.ownPrivateFor });
  const rows: Found[] = wantedKeys.size
    ? await db.memo.findMany({
        where: { AND: [{ archivedAt: null }, target ? memoUnlinkedWhere : {}, { OR: visible }] },
        select,
        orderBy: { updatedAt: "desc" },
      })
    : [];
  const namesOf = (r: Found) => [normalizeCompanyName(r.companyNamePending ?? ""), normalizeCompanyName(r.title)].filter(Boolean);
  // Q173 A: names that differ only in spaces, punctuation or accents are the same name.
  const isExact = (r: Found) => namesOf(r).some((n) => wantedKeys.has(companyNameKey(n)));
  const exact = rows.filter((r) => r.visibility === "TEAM" && isExact(r));

  let found: Found | null;
  if (target) {
    const onTarget = await db.memo.findFirst({
      where: { ...live, ...(target.kind === "company" ? memoForCompanyWhere(target.id) : { portfolioCompanyId: target.id }) },
      select,
      orderBy: { updatedAt: "desc" },
    });
    found = newest([onTarget, ...exact]);
  } else {
    found = newest(exact);
  }
  if (found) {
    return {
      outcome: { kind: "already_in_pipeline", memoId: found.id, stage: (found.decision as MemoDecision | null) ?? null },
      target,
      near,
      matchedUpdatedAt: found.updatedAt,
    };
  }

  // 4. WS184: close, only when asked (JC-PL-N). Shared entries with a close name, and the caller's own private
  // memos with an equal or close name (Q170 B), minus the ones a person ruled out (JC-PL-O); newest first, at
  // most 5 (JC-PL-R). Nothing is created until a person says it is a different company.
  if (opts.closeCheck) {
    const ruledOut = new Set(opts.notSameAs ?? []);
    const close = rows
      .filter((r) => !ruledOut.has(r.id))
      .filter((r) => (r.visibility !== "TEAM" && isExact(r)) || namesOf(r).some((n) => wantedNames.some((w) => namesClose(w, n))))
      .sort(byNewest)
      .slice(0, PIPELINE_CLOSE_LIMITS.matches);
    if (close.length) {
      const matches: PossibleMatch[] = close.map((r) => ({
        memoId: r.id,
        name: r.title,
        stage: (r.decision as MemoDecision | null) ?? null,
        ...(r.visibility === "TEAM" ? {} : { private: true as const }),
      }));
      return { outcome: { kind: "possible_match", matches }, target, near };
    }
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
  /** WS184 (JC-PL-N): return possible_match for a close name instead of creating. */
  closeCheck?: boolean;
  /** WS184 (JC-PL-P): an entry a person said IS this company: treated as already_in_pipeline on it. Drops only. */
  sameAs?: string | null;
  /** WS184 (JC-PL-O): entries a person said are a different company. At most 10. */
  notSameAs?: string[];
  /** WS184 (Q170 B): the hand-add caller's id, so their own private memos are checked too. Never set by drops. */
  ownPrivateFor?: string;
}

// WS184: refusal sentences for the new inputs. The sameAs one is the plan's; the other two are placeholders
// pending Joseph's wording (Marge sees them as invalid_input text).
export const PIPELINE_CLOSE_ERRORS = {
  sameAsUnavailable: "That Pipeline entry isn't available.",
  sameAs: "sameAs must be one Pipeline entry id (up to 100 characters).",
  notSameAs: "notSameAs must be a list of up to 10 Pipeline entry ids (each up to 100 characters).",
} as const;

const isId = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= PIPELINE_CLOSE_LIMITS.id;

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

  // WS184: the close-name inputs.
  if (input.closeCheck !== undefined && typeof input.closeCheck !== "boolean") return fail(400, "closeCheck must be true or false.");
  let sameAs: string | null = null;
  if (input.sameAs !== undefined && input.sameAs !== null) {
    if (!isId(input.sameAs)) return fail(400, PIPELINE_CLOSE_ERRORS.sameAs);
    sameAs = input.sameAs.trim();
  }
  let notSameAs: string[] = [];
  if (input.notSameAs !== undefined && input.notSameAs !== null) {
    if (!Array.isArray(input.notSameAs) || input.notSameAs.length > PIPELINE_CLOSE_LIMITS.notSameAs || !input.notSameAs.every(isId)) {
      return fail(400, PIPELINE_CLOSE_ERRORS.notSameAs);
    }
    notSameAs = input.notSameAs.map((id) => id.trim());
  }

  // A repeat createKey returns the entry it created, before any matching, so a retry never lists its own
  // entry as a possible match (WS184, agreed with Marge's lead).
  let createKey: string | null = null;
  if (input.createKey !== undefined && input.createKey !== null) {
    if (!/^[0-9a-f]{64}$/.test(input.createKey)) return fail(400, "createKey must be a sha256 hex digest.");
    createKey = input.createKey;
    const existing = await db.memo.findUnique({ where: { createKey }, select: { id: true, ownerId: true } });
    if (existing && existing.ownerId === owner.id) {
      return { ok: true, value: { outcome: { kind: "created" }, memoId: existing.id, duplicate: true, near: [] } };
    }
  }

  let match: PipelineMatch;
  let confirmedSame = false;
  if (sameAs) {
    // JC-PL-P: a person said this IS that entry. Skip matching; it must be shared and live.
    const entry = await db.memo.findFirst({
      where: { id: sameAs, visibility: "TEAM", archivedAt: null },
      select: { id: true, decision: true, updatedAt: true },
    });
    if (!entry) return fail(400, PIPELINE_CLOSE_ERRORS.sameAsUnavailable);
    confirmedSame = true;
    match = {
      outcome: { kind: "already_in_pipeline", memoId: entry.id, stage: (entry.decision as MemoDecision | null) ?? null },
      target: null,
      near: [],
      matchedUpdatedAt: entry.updatedAt,
    };
  } else {
    match = await findPipelineMatch(name.value, { companyId, ledgerId }, { closeCheck: input.closeCheck === true, notSameAs, ownPrivateFor: input.ownPrivateFor });
  }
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
      metadata: {
        memoId,
        outcome: outcome.kind,
        addedVia: input.addedVia,
        ...(confirmedSame ? { confirmedSame: true } : {}),
        ...(outcome.kind === "possible_match" ? { count: outcome.matches.length } : {}),
        ...viaMeta(opts.via),
      },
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
    metadata: {
      memoId: memo.id,
      addedVia: input.addedVia,
      linked: !!linked,
      hasDeck: !!deckUrl.value,
      ...(notSameAs.length ? { dismissedClose: notSameAs.length } : {}),
      ...viaMeta(opts.via),
    },
  });
  return { ok: true, value: { outcome, memoId: memo.id, duplicate: false, near } };
}
