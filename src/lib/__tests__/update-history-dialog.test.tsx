import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";

// Part 49 (WS194): the admin "Edit history" dialog on a published update. Placeholder data only.

// Render the dialog inline (Radix portals render nothing on the server).
vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogContent: ({ title, description, children }: { title: string; description?: string; children: ReactNode }) => (
    <div>
      <h2>{title}</h2>
      <p>{description}</p>
      {children}
    </div>
  ),
  DialogBody: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import { UpdateHistoryDialog, figureRows, historyTime, type HistoryResponse } from "@/components/admin/updates/update-history-dialog";
import type { FigureSnapshot } from "@/lib/update-revisions";

const fig = (value: string, over: Partial<FigureSnapshot> = {}): FigureSnapshot => ({
  definitionId: "d1",
  name: "MRR",
  unit: "USD",
  value,
  date: "2026-09-30T00:00:00.000Z",
  via: null,
  origin: null,
  ...over,
});

const DATA: HistoryResponse = {
  published: { at: "2026-12-02T09:15:00.000Z", by: "Pat Founder" },
  entries: [
    { kind: "figure_deleted", at: "2026-12-10T08:00:00.000Z", by: "Sam Example" },
    { kind: "figures_recorded", at: "2026-12-09T16:00:00.000Z", by: "Sam Example", count: 1 },
    {
      kind: "edit",
      at: "2026-12-09T14:05:00.000Z",
      by: "Sam Example",
      changed: ["title", "body", "figures"],
      title: { before: "Q3 update", after: "Q3 update (final)" },
      period: { before: "2026-Q3", after: "2026-Q3" },
      body: { before: "<p>Revenue grew fast.</p>", after: "<p>Revenue grew slowly.</p>" },
      figures: { before: [fig("40000")], after: [fig("42000"), fig("12", { definitionId: "d2", name: "Customers", unit: null })] },
    },
    { kind: "edit_untracked", at: "2026-12-08T10:00:00.000Z", by: "Sam Example" },
  ],
};

const render = (initial: Parameters<typeof UpdateHistoryDialog>[0]["initial"]) =>
  renderToStaticMarkup(<UpdateHistoryDialog updateId="u1" title="Q3 update" onClose={() => {}} initial={initial} />);

describe("UpdateHistoryDialog list", () => {
  it("shows the heading and every kind of row, newest first, ending with Published", () => {
    const html = render({ data: DATA });
    expect(html).toContain("<h2>Q3 update</h2>");
    expect(html).toContain("Edit history");
    const order = [
      "Sam Example deleted one of this update&#x27;s figures on the Metrics page · ",
      "Sam Example recorded 1 figure from the text · ",
      `Edited by Sam Example · ${historyTime("2026-12-09T14:05:00.000Z")}`,
      "Changed: title, text, figures",
      "See changes",
      "— Details of this edit weren&#x27;t kept.",
      `Published · ${historyTime("2026-12-02T09:15:00.000Z")}`,
    ];
    let last = -1;
    for (const s of order) {
      const at = html.indexOf(s);
      expect(at, s).toBeGreaterThan(last);
      last = at;
    }
    // Only the tracked edit has a button.
    expect(html.split("See changes").length - 1).toBe(1);
  });

  it("plural for more than one recorded figure", () => {
    const html = render({ data: { ...DATA, entries: [{ kind: "figures_recorded", at: DATA.entries[1].at, by: "Sam Example", count: 3 }] } });
    expect(html).toContain("recorded 3 figures from the text");
  });

  it("formats times as 9 Dec 2026, 14:05", () => {
    expect(historyTime("2026-12-09T14:05:00.000Z")).toMatch(/^\d{1,2} [A-Z][a-z]{2} \d{4}, \d{2}:\d{2}$/);
  });

  it("shows the error line when the history can't be read", () => {
    const html = render({ error: true });
    expect(html).toContain('role="alert"');
    expect(html).toContain("Couldn&#x27;t load the history.");
  });
});

describe("UpdateHistoryDialog changes view", () => {
  const html = render({ data: DATA, selected: 2 });

  it("has Back to history and only the changed fields", () => {
    expect(html).toContain("Back to history");
    expect(html).toContain(">Title</h3>");
    expect(html).toContain(">Text</h3>");
    expect(html).toContain(">Figures</h3>");
    expect(html).not.toContain(">Period</h3>");
  });

  it("strikes through removed words and marks added ones, on plain text", () => {
    expect(html).toMatch(/line-through[^"]*">fast<\/mark>/);
    expect(html).toMatch(/text-tone-sage-ink">slowly<\/mark>/);
    expect(html).not.toContain("&lt;p&gt;");
    expect(html).toContain(">added</mark>");
    expect(html).toContain(">removed</mark>");
  });

  it("shows the title before and after", () => {
    expect(html).toMatch(/line-through">Q3 update<\/mark> <mark[^>]*>Q3 update \(final\)<\/mark>/);
  });

  it("shows figures before and after, with (none) for an added figure", () => {
    expect(html).toContain(">Before</th>");
    expect(html).toContain(">After</th>");
    expect(html).toContain("40000 USD");
    expect(html).toContain("42000 USD");
    expect(html).toContain("Sep 30, 2026");
    expect(figureRows(DATA.entries[2].kind === "edit" ? DATA.entries[2].figures.before : [], [fig("12", { definitionId: "d2", name: "Customers", unit: null })])).toEqual([
      { name: "Customers", date: "2026-09-30T00:00:00.000Z", before: "(none)", after: "12" },
      { name: "MRR", date: "2026-09-30T00:00:00.000Z", before: "40000 USD", after: "(none)" },
    ]);
  });
});
