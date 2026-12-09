import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "fs";
import { join } from "path";

// Part 47 (WS187): the figures list. Static renders (no browser), the pure tick/payload rules and the
// approved wording. Synthetic names only.
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/updates/u1" }));

import { FiguresList, FiguresStatusLine, TextFiguresPanel } from "@/components/updates/text-figures-panel";
import { UpdateRecord, type RecordUpdate } from "@/components/admin/updates/update-record";
import { buildRecordPayload, initialEdit, type RowEdit } from "@/lib/text-figures-ui";
import { TF, outcomeLabel, recordedToast } from "@/lib/text-figures-copy";
import type { FigureRow } from "@/lib/text-figure-actions";

const row = (o: Partial<FigureRow>): FigureRow => ({
  name: "MRR",
  value: 40000,
  unit: "USD",
  written: "$40k",
  quote: "MRR is now $40k",
  month: null,
  key: "mrr",
  date: "2026-10-02",
  definitionId: "dM",
  outcome: { kind: "adds_to", metricName: "MRR" },
  unitMismatch: null,
  tickable: true,
  ...o,
});

const ROWS: FigureRow[] = [
  row({}),
  row({ name: "Active customers", key: "active customers", value: 41, unit: null, written: "41", quote: "41 customers", definitionId: null, outcome: { kind: "new_metric" } }),
  row({ name: "Revenue", key: "revenue", value: 2500000, unit: "KES", written: "KES 2.5m", quote: "Revenue KES 2.5m", definitionId: "dR", outcome: { kind: "adds_to", metricName: "Revenue" }, unitMismatch: { text: "KES", metric: "USD" } }),
  row({ name: "Amount raised", key: "amount raised", value: 1e6, written: "$1m", quote: "we raised $1m", definitionId: null, outcome: { kind: "not_tracked", reason: "fundraising" }, tickable: false }),
  row({ name: "Burn", key: "burn", value: 30000, written: "$30k", quote: "burn $30k", definitionId: "dB", outcome: { kind: "already_recorded", value: 38000, date: "2026-09-30" }, tickable: false }),
];
const edits = (): Record<string, RowEdit> => Object.fromEntries(ROWS.map((r) => [r.key, initialEdit(r)]));

describe("Q179: default ticks", () => {
  it("existing metrics ticked; new metrics, unit mismatches and unrecordable rows unticked", () => {
    expect(ROWS.map((r) => initialEdit(r).ticked)).toEqual([true, false, false, false, false]);
  });
});

describe("buildRecordPayload", () => {
  it("sends only ticked, recordable rows, with edited value and date; definitionId when known", () => {
    const e = edits();
    e["mrr"].value = "41000";
    e["mrr"].date = "2026-09-30";
    e["active customers"].ticked = true;
    e["burn"].ticked = true; // not recordable: ignored
    expect(buildRecordPayload(ROWS, e)).toEqual([
      { definitionId: "dM", unit: "USD", value: 41000, date: "2026-09-30", quote: "MRR is now $40k" },
      { name: "Active customers", unit: null, value: 41, date: "2026-10-02", quote: "41 customers" },
    ]);
  });

  it("'Record as' sends the chosen metric; an empty or bad value is not sent", () => {
    const e = edits();
    e["active customers"] = { ...e["active customers"], ticked: true, recordAs: "dA" };
    e["mrr"].value = "";
    expect(buildRecordPayload(ROWS, e)).toEqual([{ definitionId: "dA", unit: null, value: 41, date: "2026-10-02", quote: "41 customers" }]);
  });
});

describe("wording (Part 47 table)", () => {
  it("outcome labels", () => {
    expect(ROWS.map((r) => outcomeLabel(r.outcome))).toEqual([
      "Adds to MRR",
      "New metric",
      "Adds to Revenue",
      "Not recorded: looks like fundraising",
      "Already recorded: 38,000 for this period",
    ]);
    expect(outcomeLabel({ kind: "on_this_update", value: 40000 })).toBe("Already on this update: 40,000");
    expect(outcomeLabel({ kind: "not_tracked", reason: "removed_here" })).toBe("Not recorded: not tracked for this company");
    expect(outcomeLabel({ kind: "not_tracked", reason: "not_tracked_portfolio" })).toBe("Not recorded: not tracked as a metric");
  });

  it("counts, toasts and lines", () => {
    expect(TF.title(1)).toBe("Molly found 1 figure in this update");
    expect(TF.title(3)).toBe("Molly found 3 figures in this update");
    expect(TF.record(1)).toBe("Record 1 figure");
    expect(TF.record(2)).toBe("Record 2 figures");
    expect(recordedToast(2, 0)).toBe("Recorded 2 figures.");
    expect(recordedToast(2, 1)).toBe("Recorded 2 figures. 1 skipped: already recorded.");
    expect(TF.failed).toBe("Molly couldn't read figures from this update just now.");
    expect(TF.rateLimited).toBe("You've asked for figures several times in the last hour. Try again later.");
    expect(TF.none).toBe("No figures found in this update.");
    expect(TF.unitMismatch("KES", "USD")).toBe("Text says KES; this metric is in USD.");
  });
});

describe("FiguresList render", () => {
  const html = renderToStaticMarkup(
    <FiguresList rows={ROWS} edits={edits()} companyMetrics={[{ id: "dA", name: "Customers", unit: null }]} recording={false} onEdit={vi.fn()} onRecord={vi.fn()} onClose={vi.fn()} />
  );

  it("title, line, recordable rows with quotes, a closed 'not recorded' group and Record count", () => {
    expect(html).toContain("Molly found 5 figures in this update");
    expect(html).toContain("Tick the ones to record as metrics. Nothing is saved until you do.");
    expect(html).toContain("“MRR is now $40k”");
    expect(html).toContain("Text says KES; this metric is in USD.");
    expect(html).toContain("<details");
    expect(html).not.toContain("<details open");
    expect(html).toContain("2 not recorded");
    expect(html).toContain("Record 1 figure");
    expect(html).toContain("Not now");
    expect((html.match(/type="checkbox"/g) ?? []).length).toBe(3); // unrecordable rows have no checkbox
  });

  it("a new-metric row offers 'Record as' as a native select", () => {
    expect(html).toContain("<select");
    expect(html).toContain("New metric: Active customers");
    expect(html).toContain("Customers</option>");
  });

  it("phone: 44px controls, no fixed widths over 360px", () => {
    expect(html).toContain("max-md:min-h-11");
    expect(html).not.toMatch(/\bw-\[(?:[4-9]\d{2}|\d{4,})px\]/);
  });
});

describe("status lines and the reading state", () => {
  it("reading line on first render", () => {
    const html = renderToStaticMarkup(<TextFiguresPanel updateId="u1" companyMetrics={[]} isAdmin auto onRecorded={vi.fn()} onClose={vi.fn()} />);
    expect(html).toContain("Looking for figures in this update…");
  });
  it("failed has Try again; rate limited does not", () => {
    const failed = renderToStaticMarkup(<FiguresStatusLine kind="failed" onRetry={vi.fn()} onClose={vi.fn()} />);
    expect(failed).toContain("Molly couldn&#x27;t read figures from this update just now.");
    expect(failed).toContain("Try again");
    const limited = renderToStaticMarkup(<FiguresStatusLine kind="rate_limited" onRetry={vi.fn()} onClose={vi.fn()} />);
    expect(limited).toContain("Try again later.");
    expect(limited).not.toContain("<button type=\"button\" class"); // only the Close button, no Try again button
    expect(failed).toMatch(/<button[^>]*class="[^"]*"[^>]*>Try again<\/button>/);
  });
});

describe("pages and composers (WS187.3–WS187.5)", () => {
  const src = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
  it("founder composer adds ?figures=1 only after a publish", () => {
    const s = src("src/app/updates/new/page.tsx");
    expect(s).toContain('status === "SENT" ? "?figures=1" : ""');
    expect(s).toContain("savedHref(savedUpdateId!)");
  });
  it("admin composer: Publish lands on the update page only when figures are available; drafts go to the company", () => {
    const s = src("src/app/admin/companies/[id]/updates/new/page.tsx");
    expect(s).toContain('status === "SENT" && newUpdate?.id && newUpdate.figuresAvailable');
    expect(s).toContain("`/admin/companies/${companyId}`");
  });
  it("the update page reads ?figures=1 once and removes it", () => {
    const s = src("src/app/updates/[id]/page.tsx");
    expect(s).toContain('get("figures") !== "1"');
    expect(s).toContain("router.replace(`/updates/${updateId}`)");
  });
});

describe("Find figures menu item (WS187.4)", () => {
  const base: RecordUpdate = { id: "u1", title: "Q4", period: "2026-Q4", status: "SENT", body: "<p>x</p>", sentAt: "2026-12-01", scheduledFor: null, createdAt: "2026-12-01", companyId: "co1", source: "FOUNDER" };
  const noop = () => {};
  const render = (u: RecordUpdate, isAdmin: boolean, onFindFigures?: () => void) =>
    renderToStaticMarkup(
      <UpdateRecord update={u} isAdmin={isAdmin} canEdit deleting={false} sending={false} onEdit={noop} onPublish={noop} onToggleSchedule={noop} onCancelSchedule={noop} onRemoveFiled={noop} onDeleteDraft={noop} onDownloadDoc={noop} notices={<p>panel here</p>} comments={null} onFindFigures={onFindFigures} />
    );
  it("the notices slot shows for a published update", () => {
    expect(render(base, true, noop)).toContain("panel here");
  });
  it("source code gates the item on admin, not email-filed, and the handler", () => {
    const s = readFileSync(join(process.cwd(), "src/components/admin/updates/update-record.tsx"), "utf8");
    // B-413 moved the gate into the `show` list (same condition).
    expect(s).toContain("findFigures: !!onFindFigures && isAdmin && !filed,");
    expect(s).toContain("{show.findFigures && (");
    expect(s).toContain("Find figures");
  });
});
