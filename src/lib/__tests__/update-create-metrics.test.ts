import { describe, it, expect, vi, beforeEach } from "vitest";

// B-360 — the admin "Create update" composer sent `metricValues` without a
// date, so POST /api/companies/[id]/updates (which reads `metrics`) dropped
// every figure. Both composers now build the payload with one helper; the API
// refuses malformed entries. Mocked db/auth/email, synthetic data only.

vi.mock("@/lib/auth-guard", () => ({ requireCompanyAccess: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendUpdatePublishedEmail: vi.fn() }));

const defFindMany = vi.fn();
const updateCreate = vi.fn();
const updateFindUnique = vi.fn();
const valueCreateMany = vi.fn();
const tx = {
  update: { create: updateCreate },
  metricValue: { createMany: valueCreateMany },
};
vi.mock("@/lib/db", () => ({
  db: {
    metricDefinition: { findMany: (...a: unknown[]) => defFindMany(...a) },
    update: { findUnique: (...a: unknown[]) => updateFindUnique(...a) },
    company: { findUnique: vi.fn().mockResolvedValue({ name: "Acme" }) },
    $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx),
  },
}));

import { requireCompanyAccess } from "@/lib/auth-guard";
import { POST } from "@/app/api/companies/[id]/updates/route";
import { buildUpdateMetricEntries } from "@/lib/update-metric-entries";

const access = vi.mocked(requireCompanyAccess);
const FOUNDER = { id: "u1", roles: ["FOUNDER"] };
const ADMIN = { id: "a1", roles: ["ADMIN"] };
const NOW = new Date("2026-03-15T10:00:00.000Z");

const post = (body: unknown) =>
  POST(new Request("https://example.com/api", { method: "POST", body: JSON.stringify(body) }), {
    params: Promise.resolve({ id: "co-A" }),
  });
const createBody = (metrics: unknown) => ({ period: "2026-Q1", title: "T", body: "B", status: "DRAFT", metrics });

beforeEach(() => {
  vi.clearAllMocks();
  access.mockResolvedValue({ user: FOUNDER, error: null } as any);
  updateCreate.mockResolvedValue({ id: "up1" });
  updateFindUnique.mockResolvedValue({ id: "up1", title: "T", period: "2026-Q1", body: "B", metricValues: [] });
  defFindMany.mockResolvedValue([
    { id: "d-rev", companyId: "co-A" },
    { id: "d-cash", companyId: "co-A" },
  ]);
});

describe("buildUpdateMetricEntries", () => {
  it("builds metrics with a date and skips blank boxes", () => {
    expect(buildUpdateMetricEntries({ "d-rev": "1200.5", "d-cash": "  ", "d-x": "" }, NOW)).toEqual([
      { metricDefinitionId: "d-rev", value: 1200.5, date: "2026-03-15T10:00:00.000Z" },
    ]);
  });
  it("returns nothing when no box is filled", () => {
    expect(buildUpdateMetricEntries({}, NOW)).toEqual([]);
  });
});

describe("POST /api/companies/[id]/updates — metric figures", () => {
  it("admin-created update saves the typed figures with enteredById set", async () => {
    access.mockResolvedValue({ user: ADMIN, error: null } as any);
    const metrics = buildUpdateMetricEntries({ "d-rev": "1200", "d-cash": "35.5" }, NOW);
    const res = await post(createBody(metrics));
    expect(res.status).toBe(201);
    expect(valueCreateMany).toHaveBeenCalledTimes(1);
    expect(valueCreateMany.mock.calls[0][0].data).toEqual([
      { metricDefinitionId: "d-rev", value: 1200, date: NOW, updateId: "up1", enteredById: "a1" },
      { metricDefinitionId: "d-cash", value: 35.5, date: NOW, updateId: "up1", enteredById: "a1" },
    ]);
  });

  it("founder path unchanged: figures saved, no enteredById", async () => {
    const metrics = buildUpdateMetricEntries({ "d-rev": "900" }, NOW);
    const res = await post(createBody(metrics));
    expect(res.status).toBe(201);
    expect(valueCreateMany.mock.calls[0][0].data).toEqual([
      { metricDefinitionId: "d-rev", value: 900, date: NOW, updateId: "up1" },
    ]);
  });

  it("no metrics: update saved, no figures written", async () => {
    const res = await post(createBody([]));
    expect(res.status).toBe(201);
    expect(valueCreateMany).not.toHaveBeenCalled();
  });

  it.each([
    ["a non-numeric value", { metricDefinitionId: "d-rev", value: "abc", date: "2026-03-15" }, "Value is required"],
    ["a null value (NaN after JSON)", { metricDefinitionId: "d-rev", value: null, date: "2026-03-15" }, "Value is required"],
    ["a missing value", { metricDefinitionId: "d-rev", date: "2026-03-15" }, "Value is required"],
    ["a missing date", { metricDefinitionId: "d-rev", value: 5 }, "Date is required"],
    ["an unparseable date", { metricDefinitionId: "d-rev", value: 5, date: "not-a-date" }, "Invalid date."],
    ["a null entry", null, "Value is required"],
  ])("400s %s and writes nothing", async (_label, entry, message) => {
    const res = await post(createBody([entry]));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe(message);
    expect(updateCreate).not.toHaveBeenCalled();
    expect(valueCreateMany).not.toHaveBeenCalled();
  });
});
