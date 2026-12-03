import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextResponse } from "next/server";

// Part 46 (WS176): admins see a metric's other names ("Also called") on the
// Metrics tab and can forget one. Founders see no change.

vi.mock("@/lib/auth-guard", () => ({ requireAdmin: vi.fn(), requireCompanyAccess: vi.fn() }));
vi.mock("@/lib/audit", () => ({ logAdminAction: vi.fn() }));

const m = vi.hoisted(() => ({
  metricDefinition: { findMany: vi.fn() },
  metricNameRule: { findUnique: vi.fn(), findMany: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/lib/db", () => ({ db: m }));

import { requireAdmin, requireCompanyAccess } from "@/lib/auth-guard";
import { logAdminAction } from "@/lib/audit";
import { DELETE } from "@/app/api/companies/[id]/metrics/name-rules/[ruleId]/route";
import { GET } from "@/app/api/companies/[id]/metrics/history/route";

const ADMIN = { id: "a1", email: "admin@example.com", roles: ["ADMIN"] };
const FOUNDER = { id: "f1", email: "founder@example.com", roles: ["FOUNDER"] };
const RULE = { id: "r1", companyId: "co1", key: "monthly revenue", name: "Monthly revenue", kind: "SAME_AS", definitionId: "dM" };

const forget = (ruleId = "r1", id = "co1") =>
  DELETE(new Request(`https://molly.example/api/companies/${id}/metrics/name-rules/${ruleId}`, { method: "DELETE" }), {
    params: Promise.resolve({ id, ruleId }),
  });
const history = () => GET(new Request("https://molly.example/api/companies/co1/metrics/history"), { params: Promise.resolve({ id: "co1" }) });

beforeEach(() => {
  vi.mocked(requireAdmin).mockResolvedValue({ user: ADMIN, error: null } as never);
  vi.mocked(requireCompanyAccess).mockResolvedValue({ user: ADMIN, error: null } as never);
  vi.mocked(logAdminAction).mockReset();
  for (const g of Object.values(m)) Object.values(g).forEach((f) => f.mockReset());
  m.metricNameRule.findUnique.mockImplementation(async ({ where }: any) =>
    where.id === "r1" ? RULE : where.id === "rP" ? { ...RULE, id: "rP", companyId: null } : null
  );
});

describe("DELETE /api/companies/[id]/metrics/name-rules/[ruleId]", () => {
  it("an admin forgets the company's name; it is audited as METRIC_NAME_RULE_REMOVED", async () => {
    const res = await forget();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect(m.metricNameRule.delete).toHaveBeenCalledWith({ where: { id: "r1" } });
    expect(logAdminAction).toHaveBeenCalledWith(ADMIN, "METRIC_NAME_RULE_REMOVED", {
      targetType: "MetricNameRule",
      targetId: "r1",
      metadata: { companyId: "co1", name: "Monthly revenue", key: "monthly revenue", kind: "SAME_AS", definitionId: "dM" },
    });
  });

  it("a non-admin is refused and nothing is deleted", async () => {
    vi.mocked(requireAdmin).mockResolvedValue({ user: null, error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) } as never);
    expect((await forget()).status).toBe(403);
    expect(m.metricNameRule.delete).not.toHaveBeenCalled();
    expect(logAdminAction).not.toHaveBeenCalled();
  });

  it("another company's row, a portfolio row or a missing row is 404", async () => {
    expect((await forget("r1", "co2")).status).toBe(404);
    expect((await forget("rP")).status).toBe(404);
    expect((await forget("nope")).status).toBe(404);
    expect(m.metricNameRule.delete).not.toHaveBeenCalled();
    expect(logAdminAction).not.toHaveBeenCalled();
  });

  it("a database error is a 500", async () => {
    m.metricNameRule.delete.mockRejectedValue(new Error("down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await forget()).status).toBe(500);
  });
});

describe("GET /api/companies/[id]/metrics/history: alsoCalled", () => {
  const defs = [
    { id: "dM", name: "MRR", unit: "USD", values: [] },
    { id: "dU", name: "Active users", unit: null, values: [] },
  ];
  beforeEach(() => {
    m.metricDefinition.findMany.mockResolvedValue(defs);
    m.metricNameRule.findMany.mockResolvedValue([{ id: "r1", name: "Monthly revenue", definitionId: "dM" }]);
  });

  it("admins get each metric's other names, from this company's SAME_AS rows", async () => {
    const body = await (await history()).json();
    expect(body).toEqual([
      { ...defs[0], alsoCalled: [{ id: "r1", name: "Monthly revenue" }] },
      { ...defs[1], alsoCalled: [] },
    ]);
    expect(m.metricNameRule.findMany.mock.calls[0][0].where).toEqual({ companyId: "co1", kind: "SAME_AS", definitionId: { in: ["dM", "dU"] } });
  });

  it("founders get the same response as before, and the rules are not read", async () => {
    vi.mocked(requireCompanyAccess).mockResolvedValue({ user: FOUNDER, error: null } as never);
    expect(await (await history()).json()).toEqual(defs);
    expect(m.metricNameRule.findMany).not.toHaveBeenCalled();
  });
});
