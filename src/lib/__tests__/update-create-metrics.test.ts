import { describe, it, expect, vi, beforeEach } from "vitest";

// B-360 — the admin "Create update" composer sent `metricValues` without a
// date, so POST /api/companies/[id]/updates (which reads `metrics`) dropped
// every figure. Both composers now build the payload with one helper; the API
// refuses malformed entries. Mocked db/auth/email, synthetic data only.

vi.mock("@/lib/auth-guard", () => {
  const access = vi.fn();
  return { requireCompanyAccess: access, requireCompanyWriteAccess: access };
});
vi.mock("@/lib/email", () => ({ sendUpdatePublishedEmail: vi.fn() }));
vi.mock("@/lib/audit", () => ({ logAdminAction: vi.fn() }));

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
import { buildUpdateMetricEntries, periodFigureDate, metricEntriesError } from "@/lib/update-metric-entries";
import { figureDate } from "@/lib/text-figure-actions";
import { logAdminAction } from "@/lib/audit";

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
    expect(buildUpdateMetricEntries({ "d-rev": "1200.5", "d-cash": "  ", "d-x": "" }, null, NOW)).toEqual([
      { metricDefinitionId: "d-rev", value: 1200.5, date: "2026-03-15T10:00:00.000Z" },
    ]);
  });
  it("returns nothing when no box is filled", () => {
    expect(buildUpdateMetricEntries({}, "2026-Q1", NOW)).toEqual([]);
  });
  it("F209: a finished period dates the figures on its last day", () => {
    expect(buildUpdateMetricEntries({ "d-rev": "5" }, "2025-Q4", NOW)).toEqual([
      { metricDefinitionId: "d-rev", value: 5, date: "2025-12-31T00:00:00.000Z" },
    ]);
  });
});

describe("periodFigureDate (F209)", () => {
  it.each([
    ["2025-Q4", "2025-12-31T00:00:00.000Z"],
    ["2026-02", "2026-02-28T00:00:00.000Z"],
    ["2025-H2", "2025-12-31T00:00:00.000Z"],
    ["2025", "2025-12-31T00:00:00.000Z"],
    [" 2025-Q4 ", "2025-12-31T00:00:00.000Z"],
  ])("%s → its last day", (period, date) => {
    expect(periodFigureDate(period, NOW)).toBe(date);
  });
  it.each([
    ["a period still running", "2026-Q1"],
    ["a future period", "2026-Q3"],
    ["free text", "Spring 2025"],
    ["empty", ""],
    ["more than 24 months back (the text-figure rule)", "2023-Q4"],
  ])("%s → now, as before", (_label, period) => {
    expect(periodFigureDate(period, NOW)).toBe(NOW.toISOString());
  });
  it("uses the same rule as a figure read from the text", () => {
    expect(periodFigureDate("2025-09", NOW).slice(0, 10)).toBe(figureDate("2025-09", "2026-03-15"));
  });
});

describe("metricEntriesError", () => {
  it("passes good entries and names the first problem", () => {
    expect(metricEntriesError([{ metricDefinitionId: "d", value: 1, date: "2026-01-01" }])).toBeNull();
    expect(metricEntriesError([{ value: Infinity, date: "2026-01-01" }])).toBe("Value is required");
  });
});

describe("POST /api/companies/[id]/updates — audit row (F212)", () => {
  it("writes UPDATE_CREATED with ids, counts and flags only", async () => {
    access.mockResolvedValue({ user: ADMIN, error: null } as any);
    await post({ ...createBody(buildUpdateMetricEntries({ "d-rev": "1200", "d-cash": "3" }, "2026-Q1", NOW)), status: "SENT", title: "Acme secret title" });
    expect(logAdminAction).toHaveBeenCalledTimes(1);
    const [actor, action, opts] = vi.mocked(logAdminAction).mock.calls[0];
    expect(actor).toBe(ADMIN);
    expect(action).toBe("UPDATE_CREATED");
    expect(opts).toEqual({
      targetType: "Update",
      targetId: "up1",
      metadata: {
        companyId: "co-A",
        updateId: "up1",
        source: "FOUNDER",
        createdByAdmin: true,
        published: true,
        scheduled: false,
        metricCount: 2,
        definitionIds: ["d-rev", "d-cash"],
      },
    });
    const text = JSON.stringify(opts);
    for (const leak of ["Acme secret title", "1200", "2026-Q1"]) expect(text).not.toContain(leak);
  });
  it("no row when the request is refused", async () => {
    await post(createBody([{ metricDefinitionId: "d-rev", value: "x", date: "2026-01-01" }]));
    expect(logAdminAction).not.toHaveBeenCalled();
  });
});

describe("POST /api/companies/[id]/updates — metric figures", () => {
  it("admin-created update saves the typed figures with enteredById set", async () => {
    access.mockResolvedValue({ user: ADMIN, error: null } as any);
    const metrics = buildUpdateMetricEntries({ "d-rev": "1200", "d-cash": "35.5" }, "2026-Q1", NOW);
    const res = await post(createBody(metrics));
    expect(res.status).toBe(201);
    expect(valueCreateMany).toHaveBeenCalledTimes(1);
    expect(valueCreateMany.mock.calls[0][0].data).toEqual([
      { metricDefinitionId: "d-rev", value: 1200, date: NOW, updateId: "up1", enteredById: "a1" },
      { metricDefinitionId: "d-cash", value: 35.5, date: NOW, updateId: "up1", enteredById: "a1" },
    ]);
  });

  it("founder path unchanged: figures saved, no enteredById", async () => {
    const metrics = buildUpdateMetricEntries({ "d-rev": "900" }, "2026-Q1", NOW);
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
