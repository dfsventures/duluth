import { describe, it, expect } from "vitest";
import { nameMemoryFor, LEARNED_MIN_COMPANIES, type NameRuleRow } from "@/lib/metric-name-memory";

// Part 46 (WS175): the pure name memory behind metrics_list. Synthetic names only.
const at = new Date("2026-11-30T00:00:00Z");
const row = (over: Partial<NameRuleRow>): NameRuleRow => ({
  companyId: "co1",
  key: "x",
  name: "X",
  kind: "NOT_TRACKED",
  definitionId: null,
  reason: "removed",
  createdAt: at,
  ...over,
});

describe("nameMemoryFor", () => {
  it("returns empty lists with no rows", () => {
    expect(nameMemoryFor("co1", [], [])).toEqual({ notTracked: [], sameAs: [] });
  });

  it("the company's own row beats portfolio and learned rows for the same key", () => {
    const m = nameMemoryFor(
      "co1",
      [
        row({ companyId: null, key: "a", name: "A portfolio", reason: "manual" }),
        row({ key: "a", name: "A here" }),
        row({ companyId: "co2", key: "a", name: "A two" }),
      ],
      []
    );
    expect(m.notTracked).toEqual([{ key: "a", name: "A here", scope: "company", reason: "removed_here", note: "Removed by an admin on 30 Nov 2026" }]);
  });

  it("a same-as name is not also listed as not tracked", () => {
    const m = nameMemoryFor("co1", [row({ key: "b", name: "B", kind: "SAME_AS", definitionId: "d1" }), row({ companyId: null, key: "b", name: "B" })], []);
    expect(m.sameAs).toEqual([{ key: "b", name: "B", definitionId: "d1" }]);
    expect(m.notTracked).toEqual([]);
  });

  it("names the company already tracks are never listed", () => {
    const m = nameMemoryFor("co1", [row({ key: "mrr", name: "MRR" }), row({ key: "mrr2", name: "MRR2", kind: "SAME_AS", definitionId: "d1" })], ["mrr", "mrr2"]);
    expect(m).toEqual({ notTracked: [], sameAs: [] });
  });

  it(`learns a name removed at ${LEARNED_MIN_COMPANIES} companies, unless an admin dismissed it`, () => {
    const rows = [row({ companyId: "co2", key: "c", name: "C" }), row({ companyId: "co3", key: "c", name: "C" }), row({ companyId: "co2", key: "d", name: "D" })];
    expect(nameMemoryFor("co1", rows, []).notTracked).toEqual([
      { key: "c", name: "C", scope: "portfolio", reason: "not_tracked_portfolio", note: "Removed as not a metric at two or more companies" },
    ]);
    expect(nameMemoryFor("co1", [...rows, row({ companyId: null, key: "c", name: "C", kind: "TRACKED", reason: "manual" })], []).notTracked).toEqual([]);
    // the same company twice counts once
    expect(nameMemoryFor("co1", [row({ companyId: "co2", key: "e" }), row({ companyId: "co2", key: "e" })], []).notTracked).toEqual([]);
  });

  it("a non-removal company row gets the 'marked' note; a new company (null) gets portfolio entries only", () => {
    expect(nameMemoryFor("co1", [row({ reason: "manual" })], []).notTracked[0].note).toBe("Marked as not tracked by an admin on 30 Nov 2026");
    const m = nameMemoryFor(null, [row({ key: "f", name: "F" }), row({ companyId: null, key: "g", name: "G", reason: "manual" })], []);
    expect(m.notTracked.map((e) => [e.name, e.scope])).toEqual([["G", "portfolio"]]);
  });

  it("sorts company entries first, each group by name", () => {
    const m = nameMemoryFor("co1", [row({ key: "z", name: "Zed" }), row({ key: "a", name: "Alpha" }), row({ companyId: null, key: "b", name: "Beta" })], []);
    expect(m.notTracked.map((e) => e.name)).toEqual(["Alpha", "Zed", "Beta"]);
  });
});
