import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextResponse } from "next/server";

// Part 46 (WS177): Settings → "Not tracked as metrics". Admins only; every write
// is audited. Synthetic names only.

vi.mock("@/lib/auth-guard", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/lib/audit", () => ({ logAdminAction: vi.fn() }));

const m = vi.hoisted(() => {
  const metricNameRule = { findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() };
  return {
    metricNameRule,
    user: { findMany: vi.fn() },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn({ metricNameRule })),
  };
});
vi.mock("@/lib/db", () => ({ db: m }));

import { requireAdmin } from "@/lib/auth-guard";
import { logAdminAction } from "@/lib/audit";
import { GET, POST, DELETE } from "@/app/api/admin/metric-name-rules/route";
import { FUNDRAISING_EXAMPLES } from "@/lib/metric-names";
import { PORTCO_SENTENCES } from "@/lib/marge-tools/portco-contract";

const ADMIN = { id: "a1", email: "admin@example.com", roles: ["ADMIN"] };
const URL_ = "https://molly.example/api/admin/metric-name-rules";
const at = new Date("2026-11-30T00:00:00Z");
const rule = (over: Record<string, unknown>) => ({ id: "r", companyId: null, key: "x", name: "X", kind: "NOT_TRACKED", definitionId: null, reason: "manual", createdById: null, createdAt: at, ...over });

const post = (body: unknown) => POST(new Request(URL_, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
const del = (id?: string) => DELETE(new Request(id ? `${URL_}?id=${id}` : URL_, { method: "DELETE" }));
const forbidden = () => vi.mocked(requireAdmin).mockResolvedValue({ user: null, error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) } as never);

beforeEach(() => {
  vi.mocked(requireAdmin).mockResolvedValue({ user: ADMIN, error: null } as never);
  vi.mocked(logAdminAction).mockReset();
  Object.values(m.metricNameRule).forEach((f) => f.mockReset());
  m.user.findMany.mockReset();
  m.$transaction.mockClear();
  m.metricNameRule.create.mockImplementation(async ({ data }: any) => ({ id: "new", ...data }));
  m.metricNameRule.update.mockImplementation(async ({ where, data }: any) => ({ id: where.id, key: "pipeline", ...data }));
});

describe("GET /api/admin/metric-name-rules", () => {
  it("lists portfolio rows and learned entries, names who added them, and returns the built-in list", async () => {
    m.metricNameRule.findMany.mockResolvedValue([
      rule({ id: "p1", key: "headcount target", name: "Headcount target", createdById: "u1" }),
      rule({ id: "c1", companyId: "co1", key: "pipeline", name: "Pipeline", reason: "removed" }),
      rule({ id: "c2", companyId: "co2", key: "pipeline", name: "Pipeline", reason: "removed" }),
    ]);
    m.user.findMany.mockResolvedValue([{ id: "u1", name: "Admin One", email: "admin@example.com" }]);

    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      entries: [
        { id: "p1", key: "headcount target", name: "Headcount target", scope: "portfolio", companyCount: null, addedBy: "Admin One", createdAt: at.toISOString() },
        { id: null, key: "pipeline", name: "Pipeline", scope: "learned", companyCount: 2, addedBy: null, createdAt: at.toISOString() },
      ],
      builtIn: { rule: PORTCO_SENTENCES.fundraisingRule, examples: [...FUNDRAISING_EXAMPLES] },
    });
    // reads portfolio rows plus every company's NOT_TRACKED rows, nothing else
    expect(m.metricNameRule.findMany.mock.calls[0][0].where).toEqual({ OR: [{ companyId: null }, { kind: "NOT_TRACKED", companyId: { not: null } }] });
  });

  it("with no rows: an empty list and no user lookup", async () => {
    m.metricNameRule.findMany.mockResolvedValue([]);
    const body = await (await GET()).json();
    expect(body.entries).toEqual([]);
    expect(m.user.findMany).not.toHaveBeenCalled();
  });

  it("a non-admin is refused and nothing is read", async () => {
    forbidden();
    expect((await GET()).status).toBe(403);
    expect(m.metricNameRule.findMany).not.toHaveBeenCalled();
  });

  it("a database error is a 500", async () => {
    m.metricNameRule.findMany.mockRejectedValue(new Error("down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await GET()).status).toBe(500);
  });
});

describe("POST /api/admin/metric-name-rules", () => {
  it("adds a name for every company (one portfolio NOT_TRACKED row) and audits METRIC_NAME_RULE_ADDED", async () => {
    m.metricNameRule.findFirst.mockResolvedValue(null);
    const res = await post({ name: "  Headcount Target (FTE) " });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: "new", key: "headcount target", name: "Headcount Target (FTE)", kind: "NOT_TRACKED" });
    expect(m.metricNameRule.findFirst).toHaveBeenCalledWith({ where: { companyId: null, key: "headcount target" } });
    expect(m.metricNameRule.create).toHaveBeenCalledWith({
      data: { companyId: null, key: "headcount target", name: "Headcount Target (FTE)", kind: "NOT_TRACKED", definitionId: null, reason: "manual", createdById: "a1" },
    });
    expect(logAdminAction).toHaveBeenCalledWith(ADMIN, "METRIC_NAME_RULE_ADDED", {
      targetType: "MetricNameRule",
      targetId: "new",
      metadata: { companyId: null, name: "Headcount Target (FTE)", key: "headcount target", kind: "NOT_TRACKED" },
    });
  });

  it("'Track it again' writes a portfolio TRACKED row; an existing portfolio row for the key is updated, not duplicated", async () => {
    m.metricNameRule.findFirst.mockResolvedValue(rule({ id: "p9", key: "pipeline" }));
    const res = await post({ name: "Pipeline", kind: "tracked" });
    expect(res.status).toBe(201);
    expect(m.metricNameRule.create).not.toHaveBeenCalled();
    expect(m.metricNameRule.update).toHaveBeenCalledWith({
      where: { id: "p9" },
      data: { name: "Pipeline", kind: "TRACKED", definitionId: null, reason: "manual", createdById: "a1" },
    });
    expect(vi.mocked(logAdminAction).mock.calls[0][1]).toBe("METRIC_NAME_RULE_ADDED");
  });

  it("rejects a missing, blank, too long or symbol-only name, and an unknown kind, writing nothing", async () => {
    for (const body of [{}, { name: "   " }, { name: "x".repeat(201) }, { name: "!!!" }, { name: "Pipeline", kind: "same_as" }]) {
      expect((await post(body)).status, JSON.stringify(body).slice(0, 40)).toBe(400);
    }
    expect(m.metricNameRule.create).not.toHaveBeenCalled();
    expect(m.metricNameRule.update).not.toHaveBeenCalled();
    expect(logAdminAction).not.toHaveBeenCalled();
  });

  it("a non-admin is refused and nothing is written", async () => {
    forbidden();
    expect((await post({ name: "Pipeline" })).status).toBe(403);
    expect(m.$transaction).not.toHaveBeenCalled();
    expect(logAdminAction).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/admin/metric-name-rules", () => {
  it("removes a portfolio row and audits METRIC_NAME_RULE_REMOVED", async () => {
    m.metricNameRule.findUnique.mockResolvedValue(rule({ id: "p1", key: "headcount target", name: "Headcount target" }));
    const res = await del("p1");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect(m.metricNameRule.delete).toHaveBeenCalledWith({ where: { id: "p1" } });
    expect(logAdminAction).toHaveBeenCalledWith(ADMIN, "METRIC_NAME_RULE_REMOVED", {
      targetType: "MetricNameRule",
      targetId: "p1",
      metadata: { companyId: null, name: "Headcount target", key: "headcount target", kind: "NOT_TRACKED", definitionId: null },
    });
  });

  it("no id is 400; a company row or a missing row is 404; nothing is deleted", async () => {
    expect((await del()).status).toBe(400);
    m.metricNameRule.findUnique.mockResolvedValueOnce(rule({ id: "c1", companyId: "co1" })).mockResolvedValueOnce(null);
    expect((await del("c1")).status).toBe(404);
    expect((await del("nope")).status).toBe(404);
    expect(m.metricNameRule.delete).not.toHaveBeenCalled();
    expect(logAdminAction).not.toHaveBeenCalled();
  });

  it("a non-admin is refused and nothing is deleted", async () => {
    forbidden();
    expect((await del("p1")).status).toBe(403);
    expect(m.metricNameRule.findUnique).not.toHaveBeenCalled();
    expect(m.metricNameRule.delete).not.toHaveBeenCalled();
  });
});
