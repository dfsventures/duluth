import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";

// Part 46 (WS177.3): on the admin Metrics tab, a metric whose name looks like
// fundraising shows a quiet "Looks like fundraising" chip, and its remove dialog
// opens with "It isn't a metric we track" selected. Nothing changes on its own.
// The chip lives only in the admin MetricsTab; the founder Metrics page
// (src/app/company/metrics/page.tsx) does not use it.

// Render the dialog inline (Radix portals render nothing on the server).
vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogContent: ({ title, children }: { title: string; children: ReactNode }) => (
    <div>
      <h2>{title}</h2>
      {children}
    </div>
  ),
  DialogBody: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogFooter: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/ui/metric-chart", () => ({ MetricChart: () => null }));
// B-370: the tab asks before deleting one figure (the root layout's ConfirmProvider in the app).
vi.mock("@/components/ui/confirm-dialog", () => ({ useConfirm: () => async () => false }));

import { readFileSync } from "fs";
import { join } from "path";
import { MetricsTab } from "@/components/admin/company/metrics-tab";
import { RemoveMetricDialog } from "@/components/admin/company/remove-metric-dialog";
import type { MetricDefinition } from "@/components/admin/company/types";

const CHIP = "Looks like fundraising";
const metric = (over: Partial<MetricDefinition>): MetricDefinition => ({ id: "d1", name: "MRR", unit: "USD", values: [], ...over });
const tab = (metrics: MetricDefinition[]) =>
  renderToStaticMarkup(
    <MetricsTab companyId="co1" companyName="Example Co" metrics={metrics} setMetrics={() => {}} reloadMetrics={async () => {}} setMessage={() => {}} />
  );
const count = (html: string, s: string) => html.split(s).length - 1;

describe("'Looks like fundraising' chip (admin Metrics tab)", () => {
  it("shows only on names that match the fundraising list", () => {
    const html = tab([
      metric({ id: "d1", name: "Amount raised" }),
      metric({ id: "d2", name: "Monthly burn" }),
      metric({ id: "d3", name: "Pre-money valuation" }),
      metric({ id: "d4", name: "Loans disbursed" }),
    ]);
    expect(count(html, CHIP)).toBe(2);
  });

  it("does not show when no name matches", () => {
    expect(tab([metric({ name: "MRR" }), metric({ id: "d2", name: "Cash in bank" })])).not.toContain(CHIP);
  });

  it("is not on the founder Metrics page", () => {
    const founder = readFileSync(join(process.cwd(), "src/app/company/metrics/page.tsx"), "utf8");
    expect(founder).not.toContain(CHIP);
    expect(founder).not.toContain("isFundraisingName");
  });
});

describe("remove dialog preselection", () => {
  const checked = (html: string) => {
    // the label text that follows the one checked radio
    const i = html.indexOf('checked=""');
    return i === -1 ? null : html.slice(i).match(/font-medium text-foreground">([^<]+)</)?.[1] ?? null;
  };
  const dialog = (m: MetricDefinition, initialChoice?: "not_tracked") =>
    renderToStaticMarkup(
      <RemoveMetricDialog metric={m} otherMetrics={[]} companyName="Example Co" busy={false} initialChoice={initialChoice} onCancel={() => {}} onConfirm={() => {}} />
    );

  it("with initialChoice 'not_tracked' (the fundraising case), 'It isn't a metric we track' is selected even with no Marge figures", () => {
    const html = dialog(metric({ name: "Amount raised", values: [{ value: 1, date: "2026-09-30", via: null }] }), "not_tracked");
    expect(checked(html)).toBe("It isn&#x27;t a metric we track");
  });

  it("without it, the old default stands: 'Just remove it' for hand-entered figures", () => {
    const html = dialog(metric({ name: "MRR", values: [{ value: 1, date: "2026-09-30", via: null }] }));
    expect(checked(html)).toBe("Just remove it");
  });
});
