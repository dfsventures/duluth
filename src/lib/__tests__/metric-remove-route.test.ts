import { describe, it, expect, vi, beforeEach } from "vitest";

// Part 46 (WS173): removing a metric asks why, remembers "not tracked" /
// "same as" for the company, and is always audited. Adding a metric by hand
// forgets a "not tracked" entry and is audited too.

vi.mock("@/lib/auth-guard", () => {
  const access = vi.fn();
  return { requireCompanyAccess: access, requireCompanyWriteAccess: access };
});
vi.mock("@/lib/audit", () => ({ logAdminAction: vi.fn() }));

const m = vi.hoisted(() => ({
  metricDefinition: { findUnique: vi.fn(), delete: vi.fn(), create: vi.fn() },
  metricValue: { findMany: vi.fn(), updateMany: vi.fn() },
  metricNameRule: { upsert: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
}));
vi.mock("@/lib/db", () => ({
  db: { ...m, $transaction: (fn: (t: typeof m) => unknown) => fn(m) },
}));

import { requireCompanyAccess } from "@/lib/auth-guard";
import { logAdminAction } from "@/lib/audit";
import { DELETE } from "@/app/api/companies/[id]/metrics/definitions/[metricId]/route";
import { POST } from "@/app/api/companies/[id]/metrics/route";

const ADMIN = { id: "a1", email: "admin@example.com", roles: ["ADMIN"] };
const FOUNDER = { id: "f1", email: "founder@example.com", roles: ["FOUNDER"] };

const del = (body?: unknown, raw?: string) =>
  DELETE(
    new Request("https://molly.example/api/companies/co1/metrics/definitions/d1", {
      method: "DELETE",
      ...(body !== undefined || raw !== undefined
        ? { headers: { "Content-Type": "application/json" }, body: raw ?? JSON.stringify(body) }
        : {}),
    }),
    { params: Promise.resolve({ id: "co1", metricId: "d1" }) }
  );

const D1 = { id: "d1", companyId: "co1", name: "Amount Raised (USD)", unit: "USD", _count: { values: 3 } };

beforeEach(() => {
  vi.mocked(requireCompanyAccess).mockResolvedValue({ user: ADMIN, error: null } as never);
  vi.mocked(logAdminAction).mockReset();
  for (const g of Object.values(m)) Object.values(g).forEach((f) => f.mockReset());
  m.metricDefinition.findUnique.mockImplementation(async ({ where }: any) => {
    if (where.id === "d1") return D1;
    if (where.id === "d2") return { id: "d2", companyId: "co1" };
    if (where.id === "dx") return { id: "dx", companyId: "other" };
    return null;
  });
  m.metricValue.findMany.mockResolvedValue([]);
});

describe("DELETE /api/companies/[id]/metrics/definitions/[metricId]", () => {
  it("no body: deletes as before, writes no rule, audits name, unit and figure count", async () => {
    const res = await del();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect(m.metricDefinition.delete).toHaveBeenCalledWith({ where: { id: "d1" } });
    expect(m.metricNameRule.upsert).not.toHaveBeenCalled();
    expect(logAdminAction).toHaveBeenCalledTimes(1);
    expect(vi.mocked(logAdminAction).mock.calls[0]).toEqual([
      ADMIN,
      "METRIC_DEFINITION_DELETED",
      {
        targetType: "MetricDefinition",
        targetId: "d1",
        metadata: { companyId: "co1", name: "Amount Raised (USD)", unit: "USD", valueCount: 3, remember: null, sameAsId: null },
      },
    ]);
  });

  it("not_tracked upserts one company row keyed on the normalised name", async () => {
    const res = await del({ remember: "not_tracked" });
    expect(res.status).toBe(200);
    expect(m.metricNameRule.upsert).toHaveBeenCalledTimes(1);
    const arg = m.metricNameRule.upsert.mock.calls[0][0];
    expect(arg.where).toEqual({ companyId_key: { companyId: "co1", key: "amount raised" } });
    expect(arg.create).toMatchObject({ companyId: "co1", key: "amount raised", name: "Amount Raised (USD)", kind: "NOT_TRACKED", reason: "removed", createdById: "a1" });
    expect(m.metricDefinition.delete).toHaveBeenCalled();
    expect(vi.mocked(logAdminAction).mock.calls[0][2]!.metadata).toMatchObject({ remember: "not_tracked" });
  });

  it("a second removal of the same name upserts again without error", async () => {
    await del({ remember: "not_tracked" });
    const res = await del({ remember: "not_tracked" });
    expect(res.status).toBe(200);
    expect(m.metricNameRule.upsert).toHaveBeenCalledTimes(2);
  });

  it("a founder sending remember gets 403 and nothing is deleted", async () => {
    vi.mocked(requireCompanyAccess).mockResolvedValue({ user: FOUNDER, error: null } as never);
    const res = await del({ remember: "not_tracked" });
    expect(res.status).toBe(403);
    expect(m.metricDefinition.delete).not.toHaveBeenCalled();
    expect(m.metricNameRule.upsert).not.toHaveBeenCalled();
    expect(logAdminAction).not.toHaveBeenCalled();
  });

  it("a founder with no body still deletes as today (and is audited)", async () => {
    vi.mocked(requireCompanyAccess).mockResolvedValue({ user: FOUNDER, error: null } as never);
    const res = await del();
    expect(res.status).toBe(200);
    expect(m.metricDefinition.delete).toHaveBeenCalled();
    expect(vi.mocked(logAdminAction).mock.calls[0][1]).toBe("METRIC_DEFINITION_DELETED");
  });

  it("rejects a bad remember value, bad JSON, and same_as without a target", async () => {
    expect((await del({ remember: "forget" })).status).toBe(400);
    expect((await del(undefined, "{not json")).status).toBe(400);
    expect((await del({ remember: "same_as" })).status).toBe(400);
    expect(m.metricDefinition.delete).not.toHaveBeenCalled();
  });

  it("same_as must point at another metric of the same company", async () => {
    expect((await del({ remember: "same_as", sameAsId: "d1" })).status).toBe(400);
    expect((await del({ remember: "same_as", sameAsId: "dx" })).status).toBe(400);
    expect((await del({ remember: "same_as", sameAsId: "nope" })).status).toBe(400);
    expect(m.metricDefinition.delete).not.toHaveBeenCalled();
  });

  it("same_as writes the SAME_AS row, repoints old rows, moves figures onto empty dates and drops the rest", async () => {
    m.metricValue.findMany.mockImplementation(async ({ where }: any) =>
      where.metricDefinitionId === "d1"
        ? [
            { id: "v1", date: new Date("2026-09-30T00:00:00.000Z") },
            { id: "v2", date: new Date("2026-10-31T00:00:00.000Z") }, // clashes with the kept metric
            { id: "v3", date: new Date("2026-11-30T00:00:00.000Z") },
          ]
        : [{ date: new Date("2026-10-31T00:00:00.000Z") }]
    );
    const res = await del({ remember: "same_as", sameAsId: "d2" });
    expect(res.status).toBe(200);
    expect(m.metricNameRule.updateMany).toHaveBeenCalledWith({
      where: { companyId: "co1", kind: "SAME_AS", definitionId: "d1" },
      data: { definitionId: "d2" },
    });
    expect(m.metricNameRule.upsert.mock.calls[0][0].create).toMatchObject({ key: "amount raised", kind: "SAME_AS", definitionId: "d2" });
    expect(m.metricValue.updateMany).toHaveBeenCalledWith({ where: { id: { in: ["v1", "v3"] } }, data: { metricDefinitionId: "d2" } });
    // the move happens before the delete would cascade the figures
    expect(m.metricValue.updateMany.mock.invocationCallOrder[0]).toBeLessThan(m.metricDefinition.delete.mock.invocationCallOrder[0]);
    expect(vi.mocked(logAdminAction).mock.calls[0][2]!.metadata).toMatchObject({ remember: "same_as", sameAsId: "d2", moved: 2, dropped: 1 });
  });

  it("404 for a metric of another company", async () => {
    m.metricDefinition.findUnique.mockResolvedValueOnce({ ...D1, companyId: "other" });
    expect((await del()).status).toBe(404);
    expect(m.metricDefinition.delete).not.toHaveBeenCalled();
  });
});

describe("POST /api/companies/[id]/metrics", () => {
  const post = (body: unknown) =>
    POST(
      new Request("https://molly.example/api/companies/co1/metrics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ id: "co1" }) }
    );

  it("adding a remembered name by hand forgets its company NOT_TRACKED row and is audited", async () => {
    m.metricDefinition.findUnique.mockResolvedValue(null);
    m.metricDefinition.create.mockResolvedValue({ id: "d9", companyId: "co1", name: "Amount raised", unit: "USD" });
    const res = await post({ name: " Amount raised ", unit: "USD" });
    expect(res.status).toBe(201);
    expect(m.metricNameRule.deleteMany).toHaveBeenCalledWith({ where: { companyId: "co1", key: "amount raised", kind: "NOT_TRACKED" } });
    expect(vi.mocked(logAdminAction).mock.calls[0]).toEqual([
      ADMIN,
      "METRIC_DEFINITION_CREATED",
      { targetType: "MetricDefinition", targetId: "d9", metadata: { companyId: "co1", definitionId: "d9", name: "Amount raised", unit: "USD" } },
    ]);
  });

  it("a duplicate name is still a 409 and touches no rule", async () => {
    m.metricDefinition.findUnique.mockResolvedValue({ id: "d1" });
    expect((await post({ name: "MRR" })).status).toBe(409);
    expect(m.metricNameRule.deleteMany).not.toHaveBeenCalled();
    expect(logAdminAction).not.toHaveBeenCalled();
  });
});
