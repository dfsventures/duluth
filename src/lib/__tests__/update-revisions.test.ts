import { describe, it, expect } from "vitest";
import { figureSnapshot, revisionDraft, type FigureSnapshot } from "@/lib/update-revisions";

// Part 49 (WS192): pure helpers for the edit history of published updates. Synthetic data only.

const row = (defId: string, name: string, value: string, day: string) => ({
  metricDefinitionId: defId,
  value,
  date: new Date(`${day}T00:00:00Z`),
  via: null,
  origin: null,
  metricDefinition: { name, unit: null },
});

describe("figureSnapshot", () => {
  it("sorts by metric name, then date, and keeps the value as a string", () => {
    const out = figureSnapshot([
      row("d2", "Users", "10", "2025-02-28"),
      row("d1", "MRR", "7", "2025-02-28"),
      row("d1", "MRR", "5.50", "2025-01-31"),
    ]);
    expect(out.map((f) => `${f.name}|${f.date.slice(0, 10)}|${f.value}`)).toEqual([
      "MRR|2025-01-31|5.50",
      "MRR|2025-02-28|7",
      "Users|2025-02-28|10",
    ]);
  });
});

describe("revisionDraft", () => {
  const figs = (rows: ReturnType<typeof row>[]): FigureSnapshot[] => figureSnapshot(rows);
  const base = { title: "T", period: "2026-Q3", body: "<p>x</p>", figures: figs([row("d1", "MRR", "5", "2025-01-31")]) };

  it("is null when nothing changed", () => {
    expect(revisionDraft(base, { ...base })).toBeNull();
  });

  it("compares figures by metric, value and day, not by row or time of day", () => {
    const same = [{ ...base.figures[0], value: "5.0", date: "2025-01-31T12:00:00.000Z", via: "x" }];
    expect(revisionDraft(base, { ...base, figures: same })).toBeNull();
  });

  it("lists the changed fields in order and fills only their 'after'", () => {
    const d = revisionDraft(base, {
      ...base,
      body: "<p>y</p>",
      title: "T2",
      figures: figs([row("d1", "MRR", "6", "2025-01-31")]),
    });
    expect(d).toEqual({
      changed: ["title", "body", "figures"],
      titleAfter: "T2",
      periodAfter: null,
      bodyAfter: "<p>y</p>",
      figuresAfter: [expect.objectContaining({ value: "6" })],
    });
  });

  it("an added or removed figure is a change", () => {
    expect(revisionDraft(base, { ...base, figures: [] })?.changed).toEqual(["figures"]);
    const two = figs([row("d1", "MRR", "5", "2025-01-31"), row("d2", "Users", "1", "2025-01-31")]);
    expect(revisionDraft(base, { ...base, figures: two })?.figuresAfter).toHaveLength(2);
  });
});
