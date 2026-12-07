import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { emptyState, makeFakeDb, type FakeState } from "./fake-founder-db";

// Part 47 (WS186): preview and record figures read from an update's text, through Marge's evaluateMetrics.
// Mocked in-memory db (with rollback) and audit. Synthetic names only.

const h = vi.hoisted(() => ({ holder: { db: null as any }, audit: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: new Proxy({}, { get: (_t, k) => h.holder.db[k as string] }) }));
vi.mock("@/lib/audit", () => ({ logAdminAction: (...a: unknown[]) => h.audit(...a) }));
vi.mock("@/lib/email", () => new Proxy({}, { get: () => vi.fn() }));

import { planFileUpdate } from "@/lib/founder-update-actions";
import { validateFileUpdate } from "@/lib/founder-update-validate";
import {
  planFigures,
  previewFigures,
  recordFigures,
  figureDate,
  defaultFigureDate,
  textFiguresAllowed,
  textFiguresAvailable,
  textFiguresMode,
  unitMismatchOf,
  type FigureInput,
  type FigureOutcomeKind,
} from "@/lib/text-figure-actions";

let state: FakeState;
const ADMIN = { id: "admin1", email: "admin@example.com" };
const FOUNDER = { id: "f1", email: "pat@acme.example" };

const update = () => state.update.find((u) => u.id === "u1")! as { id: string; companyId: string; period: string | null; sentAt: Date | null; createdAt: Date };
const fig = (name: string, value: number, date = "2025-10-02", over: Partial<FigureInput> = {}): FigureInput => ({
  definitionId: null,
  name,
  unit: null,
  value,
  date,
  quote: `${name} was ${value}`,
  ...over,
});

beforeEach(() => {
  state = emptyState();
  h.holder.db = makeFakeDb(state).db;
  h.audit.mockReset();
  delete process.env.MARGE_METRIC_FILTER;
  state.users.push({ id: "admin1", roles: ["ADMIN"], name: "Ada Admin" }, { id: "f1", roles: ["FOUNDER"], name: "Pat Founder" });
  state.company.push({ id: "co1", name: "Acme", aliases: [], website: null, stage: "ACTIVE", createdAt: new Date("2025-01-01") });
  state.update.push({
    id: "u1",
    companyId: "co1",
    createdById: "f1",
    period: "2025-Q3",
    title: "Q3",
    body: "<p>x</p>",
    status: "SENT",
    source: "FOUNDER",
    sentAt: new Date("2025-10-02T09:00:00Z"),
    createdAt: new Date("2025-10-01T09:00:00Z"),
  });
  state.metricDefinition.push(
    { id: "dM", companyId: "co1", name: "MRR", unit: "USD" },
    { id: "dA", companyId: "co1", name: "Active customers", unit: null },
    { id: "dL", companyId: "co1", name: "Loans disbursed", unit: "USD" }
  );
  const at = new Date("2026-11-02");
  state.metricNameRule.push(
    { companyId: "co1", key: "disbursements", name: "Disbursements", kind: "SAME_AS", definitionId: "dL", reason: "manual", createdAt: at },
    { companyId: "co1", key: "website visits", name: "Website visits", kind: "NOT_TRACKED", definitionId: null, reason: "removed", createdAt: at }
  );
  // A founder's own MRR figure inside Q3: Marge keeps it, so must we.
  state.metricValue.push({ id: "v0", metricDefinitionId: "dM", value: 38000, date: new Date("2025-08-15T00:00:00Z"), updateId: null, via: null, enteredById: null, quote: null });
});
afterEach(() => {
  delete process.env.MARGE_METRIC_FILTER;
  delete process.env.TEXT_FIGURES;
});

// Marge's actions in the words of the list.
const AS_OUTCOME: Record<string, FigureOutcomeKind> = { existing: "adds_to", new: "adds_to", kept_founder: "already_recorded", not_tracked: "not_tracked", new_metric: "new_metric" };
const NAMES = ["Active customers", "Disbursements", "Website visits", "Amount raised", "MRR", "Headcount"];

async function bothPaths(metricFilter: boolean) {
  const v = validateFileUpdate({
    companyId: "co1",
    period: "2025-Q3",
    title: "Q3",
    bodyText: "x",
    sentAt: "2025-10-02",
    source: { kind: "slack_email", channelId: "C1", messageTs: "1700000000.0001", permalink: "https://slack.example/p", subject: "s", fromName: "n", fromDomain: "acme.example", forwardedBy: "x" },
    metrics: NAMES.map((name, i) => ({ name, value: i + 1, date: "2025-09-30", quote: "q" })),
    idempotencyKey: "upd_key_0001",
  });
  if (!v.ok) throw new Error(v.error);
  const marge = await planFileUpdate(ADMIN, v.value, { metricFilter });
  if (!marge.ok) throw new Error(marge.error);
  const ours = await planFigures(h.holder.db, update(), NAMES.map((n, i) => fig(n, i + 1, "2025-09-30")), { metricFilter });
  return { marge: marge.value.metricChecks, ours };
}

describe("parity with Marge (evaluateMetrics)", () => {
  it("filter on: same decision per name", async () => {
    const { marge, ours } = await bothPaths(true);
    expect(marge.map((c) => AS_OUTCOME[c.action])).toEqual(ours.map((r) => r.outcome.kind));
    expect(ours.map((r) => r.outcome.kind)).toEqual(["adds_to", "adds_to", "not_tracked", "not_tracked", "already_recorded", "new_metric"]);
    expect(ours[1]).toMatchObject({ definitionId: "dL", outcome: { kind: "adds_to", metricName: "Loans disbursed" } });
    expect(ours[2].outcome).toEqual({ kind: "not_tracked", reason: "removed_here" });
    expect(ours[3].outcome).toEqual({ kind: "not_tracked", reason: "fundraising" });
    expect(ours[4].outcome).toEqual({ kind: "already_recorded", value: 38000, date: "2025-08-15" });
    expect(marge.map((c) => c.notTracked?.reason ?? null)).toEqual(ours.map((r) => (r.outcome.kind === "not_tracked" ? r.outcome.reason : null)));
    expect(ours.map((r) => r.tickable)).toEqual([true, true, false, false, false, true]);
  });

  it("filter off: not-tracked and fundraising names become new metrics in both paths", async () => {
    const { marge, ours } = await bothPaths(false);
    expect(marge.map((c) => AS_OUTCOME[c.action])).toEqual(ours.map((r) => r.outcome.kind));
    expect(ours.map((r) => r.outcome.kind)).toEqual(["adds_to", "adds_to", "new_metric", "new_metric", "already_recorded", "new_metric"]);
  });

  it("MARGE_METRIC_FILTER drives the routes' filter the same way (smoke)", async () => {
    process.env.MARGE_METRIC_FILTER = "on";
    const { margeMetricFilterEnabled } = await import("@/lib/marge-tools/tiers");
    expect(margeMetricFilterEnabled("pat@acme.example")).toBe(true);
  });
});

describe("one figure per metric per update (JC-TF-E)", () => {
  it("a metric already on this update is on_this_update and can't be ticked", async () => {
    state.metricValue.push({ id: "vB", metricDefinitionId: "dA", value: 40, date: new Date("2025-10-02T00:00:00Z"), updateId: "u1", via: null, enteredById: null });
    const [row] = await planFigures(h.holder.db, update(), [fig("Active customers", 41)], {});
    expect(row.outcome).toEqual({ kind: "on_this_update", value: 40 });
    expect(row.tickable).toBe(false);
  });

  it("two figures for one metric in one call: only the first is tickable", async () => {
    const rows = await planFigures(h.holder.db, update(), [fig("Active customers", 41), fig("active customers", 42), fig("Headcount", 9), fig("Headcount", 10)], {});
    expect(rows.map((r) => r.outcome.kind)).toEqual(["adds_to", "on_this_update", "new_metric", "on_this_update"]);
  });

  it("recording twice writes once", async () => {
    const first = await recordFigures(FOUNDER, false, "u1", [fig("Active customers", 41)], {});
    const second = await recordFigures(FOUNDER, false, "u1", [fig("Active customers", 41)], {});
    expect(first).toEqual({ ok: true, value: { written: 1, definitionsCreated: 0, skipped: [] } });
    expect(second).toEqual({ ok: true, value: { written: 0, definitionsCreated: 0, skipped: [{ name: "Active customers", outcome: "on_this_update" }] } });
    expect(state.metricValue.filter((v) => v.updateId === "u1")).toHaveLength(1);
  });

  it("two concurrent record calls write once (per-update advisory lock)", async () => {
    // The fake runs transactions concurrently; the Postgres advisory lock serialises them. Model the lock.
    const fake = h.holder.db;
    const locks: string[] = [];
    let chain: Promise<unknown> = Promise.resolve();
    const realTx = fake.$transaction;
    fake.$executeRaw = async (strings: TemplateStringsArray, ...vals: unknown[]) => {
      locks.push(`${strings.join("?")}|${vals.join(",")}`);
      return 1;
    };
    fake.$transaction = (fn: (tx: unknown) => Promise<unknown>) => {
      const run = chain.then(() => realTx(fn));
      chain = run.catch(() => undefined);
      return run;
    };
    const [a, b] = await Promise.all([
      recordFigures(FOUNDER, false, "u1", [fig("Headcount", 9)], {}),
      recordFigures(FOUNDER, false, "u1", [fig("Headcount", 9)], {}),
    ]);
    expect(locks).toHaveLength(2);
    expect(locks[0]).toContain("pg_advisory_xact_lock");
    expect(locks[0]).toContain("update-figures:u1");
    const written = [a, b].map((r) => (r.ok ? r.value.written : -1)).sort();
    expect(written).toEqual([0, 1]);
    expect(state.metricDefinition.filter((d) => d.name === "Headcount")).toHaveLength(1);
    expect(state.metricValue.filter((v) => v.updateId === "u1")).toHaveLength(1);
  });
});

describe("recordFigures writes like a metric-box figure", () => {
  it("founder: no enteredById, no via, origin update_text, updateId set; new definition created once", async () => {
    const r = await recordFigures(FOUNDER, false, "u1", [fig("Headcount", 9, "2025-10-02", { unit: null, quote: "9 people" }), fig("Active customers", 41)], {});
    expect(r).toEqual({ ok: true, value: { written: 2, definitionsCreated: 1, skipped: [] } });
    const vals = state.metricValue.filter((v) => v.updateId === "u1");
    for (const v of vals) {
      expect(v.enteredById ?? null).toBeNull();
      expect(v.via ?? null).toBeNull();
      expect(v.origin).toBe("update_text");
    }
    expect(vals.find((v) => v.metricDefinitionId === "dA")).toMatchObject({ value: 41, date: new Date("2025-10-02T00:00:00.000Z") });
    expect(vals.map((v) => v.quote)).toContain("9 people");
  });

  it("admin: enteredById is the admin", async () => {
    await recordFigures(ADMIN, true, "u1", [fig("Active customers", 41)], {});
    expect(state.metricValue.find((v) => v.updateId === "u1")).toMatchObject({ enteredById: "admin1", origin: "update_text" });
  });

  it("a figure that became already recorded between preview and record is skipped and reported", async () => {
    const [preview] = await planFigures(h.holder.db, update(), [fig("Active customers", 41)], {});
    expect(preview.tickable).toBe(true);
    state.metricValue.push({ id: "vX", metricDefinitionId: "dA", value: 39, date: new Date("2025-09-01T00:00:00Z"), updateId: null, via: null, enteredById: null });
    const r = await recordFigures(FOUNDER, false, "u1", [fig("Active customers", 41)], {});
    expect(r).toEqual({ ok: true, value: { written: 0, definitionsCreated: 0, skipped: [{ name: "Active customers", outcome: "already_recorded" }] } });
  });

  it("audits ids and counts, never the quote", async () => {
    await recordFigures(FOUNDER, false, "u1", [fig("Headcount", 9, "2025-10-02", { quote: "secret words 9" })], {});
    const actions = h.audit.mock.calls.map((c) => c[1]);
    expect(actions).toEqual(["METRIC_DEFINITION_CREATED", "METRIC_VALUE_SET", "UPDATE_FIGURES_RECORDED"]);
    expect(JSON.stringify(h.audit.mock.calls)).not.toContain("secret words");
    expect(h.audit.mock.calls[2][2].metadata).toMatchObject({ companyId: "co1", updateId: "u1", written: 1, skipped: 0, definitionsCreated: 1 });
  });

  it("a definition id from another company is refused", async () => {
    state.company.push({ id: "co2", name: "Other", aliases: [] });
    state.metricDefinition.push({ id: "dX", companyId: "co2", name: "MRR", unit: null });
    const r = await recordFigures(FOUNDER, false, "u1", [fig("x", 1, "2025-10-02", { definitionId: "dX", name: null })], {});
    expect(r).toMatchObject({ ok: false, status: 403 });
    expect(state.metricValue.filter((v) => v.updateId === "u1")).toHaveLength(0);
  });

  it("refuses a missing update", async () => {
    expect(await recordFigures(FOUNDER, false, "nope", [fig("Headcount", 1)], {})).toMatchObject({ ok: false, status: 404 });
  });
});

describe("windows and dates", () => {
  it("a period that isn't YYYY-Qn uses the figure's calendar month (F208)", async () => {
    update().period = "Q3 2026";
    state.metricValue.push({ id: "vS", metricDefinitionId: "dA", value: 30, date: new Date("2026-09-15T00:00:00Z"), updateId: null, via: null, enteredById: null });
    const rows = await planFigures(h.holder.db, update(), [fig("Active customers", 41, "2026-10-02"), fig("Active customers", 41, "2026-09-30")], {});
    expect(rows[0].outcome.kind).toBe("adds_to");
    expect(rows[1].outcome).toEqual({ kind: "already_recorded", value: 30, date: "2026-09-15" });
  });

  it("figureDate: last day of an earlier month, within 24 months, else the default", () => {
    expect(figureDate(null, "2026-10-02")).toBe("2026-10-02");
    expect(figureDate("2026-09", "2026-10-02")).toBe("2026-09-30");
    expect(figureDate("2026-02", "2026-10-02")).toBe("2026-02-28");
    expect(figureDate("2026-10", "2026-10-02")).toBe("2026-10-02"); // last day is after the default
    expect(figureDate("2026-11", "2026-10-02")).toBe("2026-10-02");
    expect(figureDate("2024-10", "2026-10-02")).toBe("2024-10-31"); // floor is 2024-10-02
    expect(figureDate("2024-09", "2026-10-02")).toBe("2026-10-02"); // more than 24 months before
    expect(figureDate("bad", "2026-10-02")).toBe("2026-10-02");
  });

  it("defaultFigureDate: sentAt, else createdAt", () => {
    expect(defaultFigureDate({ sentAt: new Date("2026-10-02T23:00:00Z"), createdAt: new Date("2026-09-01") })).toBe("2026-10-02");
    expect(defaultFigureDate({ sentAt: null, createdAt: new Date("2026-09-01T00:00:00Z") })).toBe("2026-09-01");
  });

  it("previewFigures dates figures and keys names", async () => {
    const rows = await previewFigures(h.holder.db, update(), [{ name: "MRR", value: 40000, unit: "KES", written: "KES 40k", quote: "MRR KES 40k", month: "2025-09" }], {});
    expect(rows[0]).toMatchObject({ key: "mrr", date: "2025-09-30", definitionId: "dM", unitMismatch: { text: "KES", metric: "USD" } });
  });
});

describe("unit mismatch (JC-TF-I)", () => {
  it("flags a different currency, not the same one written differently", () => {
    expect(unitMismatchOf("KES", "USD")).toEqual({ text: "KES", metric: "USD" });
    expect(unitMismatchOf("$", "USD")).toBeNull();
    expect(unitMismatchOf("usd", "USD")).toBeNull();
    expect(unitMismatchOf(null, "USD")).toBeNull();
    expect(unitMismatchOf("USD", null)).toBeNull();
  });
});

describe("the switch and who may read (JC-TF-G)", () => {
  const sent = (days: number, source = "FOUNDER") => ({ status: "SENT", sentAt: new Date(Date.now() - days * 86400000), source });
  const admin = { roles: ["ADMIN"] };
  const founder = { roles: ["FOUNDER"] };

  it("unset or off: nobody", () => {
    expect(textFiguresMode()).toBe("off");
    expect(textFiguresAllowed(admin, sent(0))).toBe(false);
    process.env.TEXT_FIGURES = "off";
    expect(textFiguresAllowed(admin, sent(0))).toBe(false);
    process.env.TEXT_FIGURES = "yes please";
    expect(textFiguresAllowed(admin, sent(0))).toBe(false);
  });

  it("admins: admins only", () => {
    process.env.TEXT_FIGURES = " Admins ";
    expect(textFiguresAllowed(admin, sent(0))).toBe(true);
    expect(textFiguresAllowed(founder, sent(0))).toBe(false);
  });

  it("on: founders on a published update in its three-day window; admins any status; never email-filed", () => {
    process.env.TEXT_FIGURES = "on";
    expect(textFiguresAllowed(founder, sent(1))).toBe(true);
    expect(textFiguresAllowed(founder, sent(4))).toBe(false);
    expect(textFiguresAllowed(founder, { status: "DRAFT", sentAt: null, source: "FOUNDER" })).toBe(false);
    expect(textFiguresAllowed(admin, sent(40))).toBe(true);
    expect(textFiguresAllowed(admin, { status: "DRAFT", sentAt: null, source: "FOUNDER" })).toBe(true);
    expect(textFiguresAllowed(admin, sent(0, "EMAIL_VIA_MARGE"))).toBe(false);
  });

  it("available needs the API key as well", () => {
    process.env.TEXT_FIGURES = "on";
    const saved = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    expect(textFiguresAvailable(admin, sent(0))).toBe(false);
    process.env.ANTHROPIC_API_KEY = "k";
    expect(textFiguresAvailable(admin, sent(0))).toBe(true);
    if (saved === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = saved;
  });
});
