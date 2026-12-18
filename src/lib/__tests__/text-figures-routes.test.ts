import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextResponse } from "next/server";
import { emptyState, makeFakeDb, type FakeState } from "./fake-founder-db";

// Part 47 (WS186.3, WS186.4): the Find and Record routes. Mocked auth, db (in-memory), audit, rate limit and
// the Claude read. Synthetic names only.

const h = vi.hoisted(() => ({
  holder: { db: null as any },
  audit: vi.fn(),
  access: vi.fn(),
  rate: vi.fn(),
  read: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ db: new Proxy({}, { get: (_t, k) => h.holder.db[k as string] }) }));
vi.mock("@/lib/audit", () => ({ logAdminAction: (...a: unknown[]) => h.audit(...a) }));
vi.mock("@/lib/auth-guard", () => ({
  requireCompanyAccess: (...a: unknown[]) => h.access(...a),
  requireCompanyWriteAccess: (...a: unknown[]) => h.access(...a),
}));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: (...a: unknown[]) => h.rate(...a) }));
vi.mock("@/lib/text-figures", async (orig) => ({
  ...(await orig<typeof import("@/lib/text-figures")>()),
  readTextFigures: (...a: unknown[]) => h.read(...a),
}));

import { POST as find } from "@/app/api/updates/[id]/figures/route";
import { POST as record } from "@/app/api/updates/[id]/figures/record/route";
import { TextFiguresError } from "@/lib/text-figures";

let state: FakeState;
const admin = { id: "admin1", email: "admin@example.com", roles: ["ADMIN"] };
const founder = { id: "f1", email: "pat@acme.example", roles: ["FOUNDER"] };
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const post = (body?: unknown) => new Request("http://x", { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
const as = (user: unknown) => h.access.mockResolvedValue({ user, error: null });

const MRR = { name: "MRR", value: 40000, unit: "USD", written: "$40k", quote: "MRR is now $40k", month: null };
const NEW = { name: "Headcount", value: 9, unit: null, written: "9", quote: "9 people", month: null };

beforeEach(() => {
  state = emptyState();
  h.holder.db = makeFakeDb(state).db;
  for (const m of [h.audit, h.access, h.rate, h.read]) m.mockReset();
  h.rate.mockResolvedValue(true);
  as(founder);
  process.env.TEXT_FIGURES = "on";
  delete process.env.MARGE_METRIC_FILTER;
  state.users.push({ id: "admin1", roles: ["ADMIN"] }, { id: "f1", roles: ["FOUNDER"] });
  state.company.push({ id: "co1", name: "Acme", aliases: [] });
  state.update.push({
    id: "u1",
    companyId: "co1",
    createdById: "f1",
    period: "2026-Q4",
    title: "Q4",
    body: "<p>MRR is now $40k with 9 people.</p>",
    status: "SENT",
    source: "FOUNDER",
    sentAt: new Date(Date.now() - 86400000),
    createdAt: new Date(Date.now() - 2 * 86400000),
  });
  state.metricDefinition.push({ id: "dM", companyId: "co1", name: "MRR", unit: "USD" });
  h.read.mockResolvedValue({ figures: [MRR, NEW], usage: { inputTokens: 1200, outputTokens: 300 } });
});
afterEach(() => {
  delete process.env.TEXT_FIGURES;
});

const u1 = () => state.update.find((u) => u.id === "u1")!;
const snapshot = () => JSON.stringify({ update: state.update, values: state.metricValue, defs: state.metricDefinition });

describe("POST /api/updates/[id]/figures (Find)", () => {
  it("returns rows decided by the shared rules and audits the read without text", async () => {
    const before = snapshot();
    const res = await find(post(), params("u1"));
    expect(res.status).toBe(200);
    const { figures } = await res.json();
    expect(figures.map((f: any) => [f.name, f.outcome.kind, f.tickable])).toEqual([
      ["MRR", "adds_to", true],
      ["Headcount", "new_metric", true],
    ]);
    expect(figures[0]).toMatchObject({ definitionId: "dM", key: "mrr", written: "$40k" });
    expect(snapshot()).toBe(before); // Find writes nothing
    expect(h.audit).toHaveBeenCalledTimes(1);
    const [actor, action, opts] = h.audit.mock.calls[0];
    expect(actor).toBe(founder);
    expect(action).toBe("UPDATE_FIGURES_READ");
    expect(opts.metadata).toEqual({ companyId: "co1", updateId: "u1", found: 2, inputTokens: 1200, outputTokens: 300 });
    // The read gets the stored body, never anything from the request.
    expect(h.read.mock.calls[0][0]).toMatchObject({ updateBodyHtml: "<p>MRR is now $40k with 9 people.</p>", knownMetrics: [{ name: "MRR", unit: "USD" }], period: "2026-Q4" });
  });

  it("checks all three rate limits", async () => {
    await find(post(), params("u1"));
    expect(h.rate.mock.calls).toEqual([
      ["text-figures-user", "f1", 20],
      ["text-figures-update", "u1", 5],
      ["text-figures", "global", 60],
    ]);
  });

  it("404 for a missing update", async () => {
    expect((await find(post(), params("nope"))).status).toBe(404);
  });

  it("401 with no session, 403 for another company's founder", async () => {
    h.access.mockResolvedValue({ user: null, error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) });
    expect((await find(post(), params("u1"))).status).toBe(401);
    h.access.mockResolvedValue({ user: null, error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) });
    expect((await find(post(), params("u1"))).status).toBe(403);
    expect(h.read).not.toHaveBeenCalled();
  });

  it("403 for an email-filed update, even for an admin", async () => {
    as(admin);
    u1().source = "EMAIL_VIA_MARGE";
    const res = await find(post(), params("u1"));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Not available for this update." });
  });

  it("403 for a founder after three days; an admin still may", async () => {
    u1().sentAt = new Date(Date.now() - 4 * 86400000);
    expect((await find(post(), params("u1"))).status).toBe(403);
    as(admin);
    expect((await find(post(), params("u1"))).status).toBe(200);
  });

  it("403 when the switch is off or unset; admins-only blocks founders", async () => {
    delete process.env.TEXT_FIGURES;
    expect((await find(post(), params("u1"))).status).toBe(403);
    process.env.TEXT_FIGURES = "admins";
    expect((await find(post(), params("u1"))).status).toBe(403);
    expect(h.read).not.toHaveBeenCalled();
  });

  it("429 when any limit is hit, with no model call", async () => {
    h.rate.mockImplementation(async (bucket: string) => bucket !== "text-figures");
    const res = await find(post(), params("u1"));
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "rate_limited" });
    expect(h.read).not.toHaveBeenCalled();
  });

  it("SDK failure → 502 and the update and its figures unchanged", async () => {
    const before = snapshot();
    h.read.mockRejectedValue(new TextFiguresError("read_failed"));
    const res = await find(post(), params("u1"));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "read_failed" });
    expect(snapshot()).toBe(before);
    expect(h.audit).not.toHaveBeenCalled();
  });

  it("a malformed reply is also 502", async () => {
    h.read.mockRejectedValue(new TextFiguresError("bad_reply"));
    expect((await find(post(), params("u1"))).status).toBe(502);
  });

  it("missing key → 503", async () => {
    h.read.mockRejectedValue(new TextFiguresError("unavailable"));
    expect((await find(post(), params("u1"))).status).toBe(503);
  });
});

describe("POST /api/updates/[id]/figures/record (Record)", () => {
  it("records a plain figure: replaceValueId, via, origin and extra fields from the browser are discarded", async () => {
    state.metricValue.push({ id: "vOld", metricDefinitionId: "dM", value: 1, date: new Date("2020-01-01"), updateId: null, via: "marge" });
    const res = await record(
      post({ figures: [{ definitionId: "dM", value: 40000, date: "2026-12-01", quote: "MRR is now $40k", replaceValueId: "vOld", via: "marge", origin: "email", enteredById: "admin1", hack: true }] }),
      params("u1")
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ written: 1, definitionsCreated: 0, skipped: [] });
    const v = state.metricValue.find((x) => x.updateId === "u1")!;
    expect(v).toMatchObject({ metricDefinitionId: "dM", value: 40000, origin: "update_text", quote: "MRR is now $40k" });
    expect(v.via ?? null).toBeNull();
    expect(v.enteredById ?? null).toBeNull();
    expect(v.hack).toBeUndefined();
    expect(state.metricValue.find((x) => x.id === "vOld")).toMatchObject({ value: 1, updateId: null }); // untouched
    expect(h.audit.mock.calls.map((c) => c[1])).toEqual(["METRIC_VALUE_SET", "UPDATE_FIGURES_RECORDED"]);
    expect(h.rate).toHaveBeenCalledWith("text-figures-record", "f1", 60);
  });

  it("21 figures → 400", async () => {
    const figures = Array.from({ length: 21 }, (_, i) => ({ name: `M${i}`, value: i, date: "2026-12-01" }));
    const res = await record(post({ figures }), params("u1"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "An update can carry at most 20 figures." });
    expect(state.metricValue).toHaveLength(0);
  });

  it("an invalid figure → 400 and nothing written", async () => {
    const res = await record(post({ figures: [{ name: "Headcount", value: 9, date: "2026-12-01" }, { name: "Bad", value: "x", date: "2026-12-01" }] }), params("u1"));
    expect(res.status).toBe(400);
    expect(state.metricValue).toHaveLength(0);
    expect((await record(post({ nope: 1 }), params("u1"))).status).toBe(400);
  });

  it("same access rules as Find", async () => {
    delete process.env.TEXT_FIGURES;
    expect((await record(post({ figures: [] }), params("u1"))).status).toBe(403);
    process.env.TEXT_FIGURES = "on";
    u1().source = "EMAIL_VIA_MARGE";
    expect((await record(post({ figures: [] }), params("u1"))).status).toBe(403);
    u1().source = "FOUNDER";
    h.rate.mockResolvedValue(false);
    expect((await record(post({ figures: [] }), params("u1"))).status).toBe(429);
  });

  it("an admin's figure carries enteredById", async () => {
    as(admin);
    await record(post({ figures: [{ name: "Headcount", value: 9, date: "2026-12-01" }] }), params("u1"));
    expect(state.metricValue[0]).toMatchObject({ enteredById: "admin1", origin: "update_text" });
  });
});
