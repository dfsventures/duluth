import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// B-370: an admin can delete one figure on the company's Metrics tab without removing the metric.
// The route is admin-only, scoped to the company and the metric, and audits ids only (never the value).

vi.mock("@/lib/auth-guard", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/lib/audit", () => ({ logAdminAction: vi.fn() }));
vi.mock("@/components/ui/metric-chart", () => ({ MetricChart: () => null }));
vi.mock("@/components/ui/confirm-dialog", () => ({ useConfirm: () => async () => false }));

const m = vi.hoisted(() => ({ metricValue: { findUnique: vi.fn(), delete: vi.fn() } }));
vi.mock("@/lib/db", () => ({ db: m }));

import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-guard";
import { logAdminAction } from "@/lib/audit";
import { DELETE } from "@/app/api/companies/[id]/metrics/definitions/[metricId]/values/[valueId]/route";
import { MetricsTab } from "@/components/admin/company/metrics-tab";
import { formatDate, formatFigureDate } from "@/lib/utils";

const ADMIN = { id: "a1", email: "admin@example.com", roles: ["ADMIN"] };

const del = (id = "co1", metricId = "d1", valueId = "v1") =>
  DELETE(new Request(`https://molly.example/api/companies/${id}/metrics/definitions/${metricId}/values/${valueId}`, { method: "DELETE" }), {
    params: Promise.resolve({ id, metricId, valueId }),
  });

beforeEach(() => {
  vi.mocked(requireAdmin).mockResolvedValue({ user: ADMIN, error: null } as never);
  vi.mocked(logAdminAction).mockReset();
  m.metricValue.findUnique.mockReset();
  m.metricValue.delete.mockReset();
  m.metricValue.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) =>
    where.id === "v1" ? { id: "v1", metricDefinitionId: "d1", updateId: "u1", metricDefinition: { companyId: "co1" } } : null
  );
});

describe("DELETE /api/companies/[id]/metrics/definitions/[metricId]/values/[valueId]", () => {
  it("deletes only that figure and audits ids, never the value", async () => {
    const res = await del();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect(m.metricValue.delete).toHaveBeenCalledWith({ where: { id: "v1" } });
    expect(vi.mocked(logAdminAction).mock.calls).toEqual([
      [ADMIN, "METRIC_VALUE_DELETED", { targetType: "MetricValue", targetId: "v1", metadata: { companyId: "co1", definitionId: "d1", valueId: "v1", updateId: "u1" } }],
    ]);
  });

  it("is admin-only: a founder's request is refused before any read", async () => {
    vi.mocked(requireAdmin).mockResolvedValue({ user: null, error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) } as never);
    const res = await del();
    expect(res.status).toBe(403);
    expect(m.metricValue.findUnique).not.toHaveBeenCalled();
    expect(m.metricValue.delete).not.toHaveBeenCalled();
  });

  it("404s a figure of another metric or another company, or one that doesn't exist", async () => {
    for (const [id, metricId, valueId] of [["co2", "d1", "v1"], ["co1", "d2", "v1"], ["co1", "d1", "nope"]]) {
      const res = await del(id, metricId, valueId);
      expect(res.status).toBe(404);
    }
    expect(m.metricValue.delete).not.toHaveBeenCalled();
    expect(logAdminAction).not.toHaveBeenCalled();
  });

  it("500s with the usual body when the delete throws", async () => {
    m.metricValue.delete.mockRejectedValue(new Error("db down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await del();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Internal server error" });
  });
});

describe("Metrics tab: a bin per figure", () => {
  const html = renderToStaticMarkup(
    <MetricsTab
      companyId="co1"
      metrics={[
        {
          id: "d1",
          name: "MRR",
          unit: "USD",
          values: [
            { id: "v1", value: 123, date: "2026-09-30T00:00:00.000Z" },
            { id: "v2", value: 100, date: "2026-08-31T00:00:00.000Z" },
            { value: 90, date: "2026-07-31T00:00:00.000Z" }, // no id (an old response): no bin
          ],
        },
      ]}
      setMetrics={() => {}}
      reloadMetrics={async () => {}}
      setMessage={() => {}}
    />
  );

  it("shows one delete button per figure that has an id, beside the metric's own remove button", () => {
    expect(html.split('title="Delete figure"').length - 1).toBe(2);
    expect(html).toContain('aria-label="Delete the Sep 30, 2026 figure for MRR"');
    expect(html).toContain('aria-label="Remove MRR"');
  });
});

describe("formatFigureDate (B-370: period figures read a day early west of UTC)", () => {
  it("reads the stored calendar day whatever the viewer's time zone", () => {
    expect(formatFigureDate("2026-09-30T00:00:00.000Z")).toBe("Sep 30, 2026");
    expect(formatFigureDate("2026-09-30T23:59:59.999Z")).toBe("Sep 30, 2026");
    expect(formatFigureDate(new Date("2025-12-31T00:00:00.000Z"))).toBe("Dec 31, 2025");
  });

  it("in a US time zone, where the old formatDate showed the day before", () => {
    const before = process.env.TZ;
    process.env.TZ = "America/New_York";
    try {
      expect(formatDate("2026-09-30T00:00:00.000Z")).toBe("Sep 29, 2026"); // the B-366 live check's "wrong" row
      expect(formatFigureDate("2026-09-30T00:00:00.000Z")).toBe("Sep 30, 2026");
    } finally {
      if (before === undefined) delete process.env.TZ;
      else process.env.TZ = before;
    }
  });
});
