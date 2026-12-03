import { describe, it, expect, vi, beforeEach } from "vitest";
import crypto from "crypto";

// B-173 rev 3 (WS180.6): addToPipeline and its matching rules against a small fake database that
// evaluates the `where` clauses, so a private memo leaking into a match fails here.

const audit = vi.hoisted(() => ({ logAdminAction: vi.fn() }));
vi.mock("@/lib/audit", () => audit);

type Row = Record<string, any>;
const state = vi.hoisted(() => ({ memos: [] as Row[], companies: [] as Row[], ledger: [] as Row[] }));

function matches(where: Row | undefined, row: Row): boolean {
  if (!where) return true;
  return Object.entries(where).every(([k, v]) => {
    if (k === "AND") return (v as Row[]).every((w) => matches(w, row));
    if (k === "OR") return (v as Row[]).some((w) => matches(w, row));
    if (v && typeof v === "object" && !(v instanceof Date)) return row[k] != null && matches(v as Row, row[k]);
    return (row[k] ?? null) === (v ?? null);
  });
}
const withLedger = (m: Row) => ({ ...m, portfolioCompany: m.portfolioCompanyId ? state.ledger.find((l) => l.id === m.portfolioCompanyId) ?? null : null });
const byUpdated = (a: Row, b: Row) => b.updatedAt.getTime() - a.updatedAt.getTime();
const ledgerOut = (l: Row) => ({ companyId: null, ...l, _count: { deals: l.deals ?? 0 } });

vi.mock("@/lib/db", () => {
  const db: Row = {
    memo: {
      findUnique: vi.fn(async ({ where }: Row) => state.memos.find((m) => m.createKey === where.createKey) ?? null),
      findFirst: vi.fn(async ({ where }: Row) => state.memos.map(withLedger).filter((m) => matches(where, m)).sort(byUpdated)[0] ?? null),
      findMany: vi.fn(async ({ where }: Row) => state.memos.map(withLedger).filter((m) => matches(where, m))),
      create: vi.fn(async ({ data }: Row) => {
        if (data.createKey && state.memos.some((m) => m.createKey === data.createKey)) throw Object.assign(new Error("unique"), { code: "P2002" });
        const { sections, ...rest } = data;
        const row = { id: `new${state.memos.length + 1}`, version: 1, archivedAt: null, updatedAt: new Date(), ...rest, sections: sections.create };
        state.memos.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: Row) => Object.assign(state.memos.find((m) => m.id === where.id)!, data)),
    },
    company: {
      findFirst: vi.fn(async ({ where }: Row) => state.companies.find((c) => c.id === where.id) ?? null),
      findMany: vi.fn(async () => state.companies),
    },
    portfolioCompany: {
      findUnique: vi.fn(async ({ where }: Row) => {
        const l = state.ledger.find((x) => x.id === where.id);
        return l ? ledgerOut(l) : null;
      }),
      findFirst: vi.fn(async ({ where }: Row) => {
        const l = state.ledger.find((x) => x.companyId === where.companyId);
        return l ? ledgerOut(l) : null;
      }),
      findMany: vi.fn(async () => state.ledger.map((l) => ({ companyId: null, ...l }))),
    },
    memoTemplate: { findFirst: vi.fn(async () => null) },
  };
  return { db };
});

import { db } from "@/lib/db";
import { addToPipeline, findPipelineMatch } from "@/lib/pipeline-actions";

const U1 = { id: "u1", email: "sam@example.com" };
const OWNER = { id: "u9" };
const old = new Date("2026-06-01T00:00:00Z");
const memo = (over: Row): Row => ({
  title: "x", ownerId: "u2", visibility: "TEAM", decision: "IN_PROGRESS", archivedAt: null, companyId: null, portfolioCompanyId: null,
  companyNamePending: null, version: 1, updatedAt: old, ...over,
});
const hand = { addedVia: "hand" as const };
const add = (input: Row, dryRun = false) => addToPipeline(U1, U1, { ...hand, ...input } as never, { dryRun });

beforeEach(() => {
  state.memos = [];
  state.companies = [
    { id: "c-active", name: "Globex", aliases: [], stage: "ACTIVE" },
    { id: "c-dil", name: "Initech", aliases: [], stage: "DILIGENCE" },
  ];
  state.ledger = [
    { id: "l-deals", name: "Umbrella", companyId: null, deals: 2 },
    { id: "l-none", name: "Hooli", companyId: null, deals: 0 },
  ];
  audit.logAdminAction.mockReset();
  vi.mocked(db.memo.create).mockClear();
  vi.mocked(db.memo.update).mockClear();
});

describe("outcomes", () => {
  it("created: one TEAM entry in Evaluating, owned by the owner, with empty template sections, unlinked by name", async () => {
    const r = await addToPipeline(U1, OWNER, { companyName: "Acme", notes: "Met at a demo day.", deckUrl: "https://example.com/d.pdf", source: "Founder Intro", ...hand }, { dryRun: false });
    expect(r.ok && r.value.outcome).toEqual({ kind: "created" });
    const m = state.memos[0];
    expect(m).toMatchObject({
      title: "Acme", companyNamePending: "Acme", companyId: null, ownerId: "u9", visibility: "TEAM", decision: "IN_PROGRESS",
      addedVia: "hand", notes: "Met at a demo day.", deckUrl: "https://example.com/d.pdf", source: "Founder Intro", draftedByMarge: false,
    });
    expect(m.decisionAt).toBeInstanceOf(Date);
    expect(m.sections.length).toBeGreaterThan(0);
    expect(m.sections.every((s: Row) => s.markdown === "" && s.revisions.create[0].editedById === "u9")).toBe(true);
  });

  it("a name that matches a Molly company exactly is still not linked without an id (F204)", async () => {
    await add({ companyName: "Initech" });
    expect(state.memos[0]).toMatchObject({ companyId: null, companyNamePending: "Initech" });
  });

  it("an id links: a company id, or a ledger row (without deals)", async () => {
    await add({ companyName: "Initech", companyId: "c-dil" });
    expect(state.memos[0]).toMatchObject({ companyId: "c-dil", companyNamePending: null });
    await add({ companyName: "Hooli", ledgerId: "l-none" });
    expect(state.memos[1]).toMatchObject({ portfolioCompanyId: "l-none", companyId: null });
  });

  it("an unknown id, or both ids, is a 400 and writes nothing", async () => {
    expect(await add({ companyName: "Acme", companyId: "nope" })).toMatchObject({ ok: false, status: 400 });
    expect(await add({ companyName: "Acme", companyId: "c-dil", ledgerId: "l-none" })).toMatchObject({ ok: false, status: 400 });
    expect(state.memos).toHaveLength(0);
  });

  it("in_portfolio: an ACTIVE company (by id or exact name), or a ledger row with deals; nothing written", async () => {
    for (const input of [{ companyName: "Globex" }, { companyName: "whatever", companyId: "c-active" }, { companyName: "Umbrella" }, { companyName: "x", ledgerId: "l-deals" }]) {
      const r = await add(input);
      expect(r.ok && r.value.outcome.kind, JSON.stringify(input)).toBe("in_portfolio");
    }
    expect(state.memos).toHaveLength(0);
    expect(db.memo.create).not.toHaveBeenCalled();
  });

  it("a DILIGENCE company and a ledger row without deals are not portfolio", async () => {
    expect((await findPipelineMatch("Initech", {})).outcome.kind).toBe("created");
    expect((await findPipelineMatch("Hooli", {})).outcome.kind).toBe("created");
  });

  it("a ledger row linked to a Company with deals makes that Company portfolio", async () => {
    state.ledger.push({ id: "l-dil", name: "Initech Ltd", companyId: "c-dil", deals: 1 });
    expect((await findPipelineMatch("Initech", { companyId: "c-dil" })).outcome.kind).toBe("in_portfolio");
  });

  it("already_in_pipeline: by pending name or title (normalised), in any stage including Later and Passed", async () => {
    state.memos.push(memo({ id: "later", title: "Acme memo", companyNamePending: "Acme Inc.", decision: "LATER" }));
    state.memos.push(memo({ id: "passed", title: "Example Labs", decision: "PASSED" }));
    const a = await add({ companyName: "acme inc" });
    expect(a.ok && a.value.outcome).toEqual({ kind: "already_in_pipeline", memoId: "later", stage: "LATER" });
    const b = await add({ companyName: "Example Labs" });
    expect(b.ok && b.value.outcome).toEqual({ kind: "already_in_pipeline", memoId: "passed", stage: "PASSED" });
    expect(db.memo.create).not.toHaveBeenCalled();
  });

  it("already_in_pipeline: by the target company, the most recently updated one", async () => {
    state.memos.push(memo({ id: "a", companyId: "c-dil", updatedAt: new Date("2026-01-01") }));
    state.memos.push(memo({ id: "b", companyId: "c-dil", updatedAt: new Date("2026-02-01"), decision: "MEMO" }));
    const r = await add({ companyName: "Initech" });
    expect(r.ok && r.value.outcome).toEqual({ kind: "already_in_pipeline", memoId: "b", stage: "MEMO" });
  });

  it("with an id, an unlinked shared entry whose name matches exactly is still caught (WS182 fix)", async () => {
    state.memos.push(memo({ id: "hand", title: "Initech", companyNamePending: "Initech Ltd.", decision: "LATER", updatedAt: new Date("2026-03-01") }));
    const r = await add({ companyName: "initech ltd", companyId: "c-dil" });
    expect(r.ok && r.value.outcome).toEqual({ kind: "already_in_pipeline", memoId: "hand", stage: "LATER" });
    // The target company's own name counts too, so a deck titled differently still finds the hand-add.
    expect((await findPipelineMatch("Initech Payments deck", { companyId: "c-dil" })).outcome).toMatchObject({ memoId: "hand" });
    expect(db.memo.create).not.toHaveBeenCalled();
  });

  it("with an id, a name match on a memo linked to ANOTHER company does not count; a private unlinked one never does", async () => {
    state.memos.push(memo({ id: "other", title: "Initech", companyId: "c-active" }));
    state.memos.push(memo({ id: "mine", title: "Initech", visibility: "PRIVATE", ownerId: "u1" }));
    expect((await findPipelineMatch("Initech", { companyId: "c-dil" })).outcome.kind).toBe("created");
  });

  it("with an id, the newest of the linked entry and an unlinked name match wins", async () => {
    state.memos.push(memo({ id: "linked", companyId: "c-dil", updatedAt: new Date("2026-01-01") }));
    state.memos.push(memo({ id: "hand", title: "Initech", updatedAt: new Date("2026-02-01"), decision: "PASSED" }));
    expect((await findPipelineMatch("Initech", { companyId: "c-dil" })).outcome).toEqual({ kind: "already_in_pipeline", memoId: "hand", stage: "PASSED" });
  });

  it("private and archived memos never match: the team entry is created beside them", async () => {
    state.memos.push(memo({ id: "private", title: "Acme", visibility: "PRIVATE", ownerId: "u1" }));
    state.memos.push(memo({ id: "gone", title: "Acme", archivedAt: new Date() }));
    const r = await add({ companyName: "Acme" });
    expect(r.ok && r.value.outcome.kind).toBe("created");
    expect(state.memos).toHaveLength(3);
  });

  it("dry run reads only and lists near names", async () => {
    state.companies.push({ id: "c-near", name: "Acme Labs", aliases: [], stage: "DILIGENCE" });
    const r = await add({ companyName: "Acme" }, true);
    expect(r.ok && r.value).toEqual({ outcome: { kind: "created" }, memoId: null, duplicate: false, near: ["Acme Labs"] });
    expect(state.memos).toHaveLength(0);
    expect(audit.logAdminAction).not.toHaveBeenCalled();
  });
});

describe("drops", () => {
  const drop = (input: Row) =>
    addToPipeline(U1, OWNER, { addedVia: "marge_drop", ...input } as never, { dryRun: false, via: { via: "marge", margeActionId: "act1" } });

  it("a drop matching an entry sets lastDroppedAt without bumping version or updatedAt", async () => {
    state.memos.push(memo({ id: "later", title: "Acme", decision: "LATER", version: 4 }));
    const r = await drop({ companyName: "Acme" });
    expect(r.ok && r.value.outcome.kind).toBe("already_in_pipeline");
    expect(state.memos[0].lastDroppedAt).toBeInstanceOf(Date);
    expect(state.memos[0]).toMatchObject({ version: 4, decision: "LATER", updatedAt: old });
    expect(audit.logAdminAction.mock.calls[0][1]).toBe("PIPELINE_MATCHED");
  });

  it("a hand-add matching an entry writes nothing", async () => {
    state.memos.push(memo({ id: "later", title: "Acme", decision: "LATER" }));
    await add({ companyName: "Acme" });
    expect(state.memos[0].lastDroppedAt).toBeUndefined();
    expect(db.memo.update).not.toHaveBeenCalled();
  });

  it("a dropped deck link must be a Slack link; a drop summary is capped at 600", async () => {
    expect(await drop({ companyName: "Acme", deckUrl: "https://example.com/d.pdf" })).toMatchObject({ ok: false, status: 400 });
    expect(await drop({ companyName: "Acme", notes: "x".repeat(601) })).toMatchObject({ ok: false, status: 400 });
    const r = await drop({ companyName: "Acme", deckUrl: "https://example.slack.com/files/U000/F000/deck.pdf", broughtByName: "Sam Example" });
    expect(r.ok).toBe(true);
    expect(state.memos[0]).toMatchObject({ addedVia: "marge_drop", draftedByMarge: true, broughtByName: "Sam Example" });
  });

  it("brought-by is a name, never an email", async () => {
    expect(await drop({ companyName: "Acme", broughtByName: "sam@example.com" })).toMatchObject({ ok: false, status: 400 });
  });

  it("the same createKey twice makes one entry", async () => {
    const key = crypto.createHash("sha256").update("drop:u9:drop-F000").digest("hex");
    const a = await drop({ companyName: "Acme", createKey: key });
    const b = await drop({ companyName: "Acme", createKey: key });
    expect(a.ok && b.ok && a.value.memoId === b.value.memoId).toBe(true);
    expect(b.ok && b.value.duplicate).toBe(true);
    expect(state.memos).toHaveLength(1);
    expect(await drop({ companyName: "Acme", createKey: "not-a-hash" })).toMatchObject({ ok: false, status: 400 });
  });
});

describe("audit", () => {
  it("carries ids, flags and outcomes; never the name, notes or link", async () => {
    await add({ companyName: "Acme Secretco", notes: "Confidential note", deckUrl: "https://example.com/secret.pdf" });
    state.memos.push(memo({ id: "p", title: "Globex2" }));
    await add({ companyName: "Globex2" });
    await add({ companyName: "Globex" });
    const calls = audit.logAdminAction.mock.calls;
    expect(calls.map((c) => c[1])).toEqual(["PIPELINE_ADDED", "PIPELINE_MATCHED", "PIPELINE_MATCHED"]);
    expect(calls[0][2].metadata).toEqual({ memoId: "new1", addedVia: "hand", linked: false, hasDeck: true });
    expect(calls[1][2].metadata).toMatchObject({ memoId: "p", outcome: "already_in_pipeline" });
    expect(calls[2][2].metadata).toMatchObject({ memoId: null, outcome: "in_portfolio" });
    const text = JSON.stringify(calls);
    for (const s of ["Secretco", "Confidential", "secret.pdf", "Globex"]) expect(text).not.toContain(s);
  });
});
