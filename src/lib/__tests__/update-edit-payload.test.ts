import { describe, it, expect } from "vitest";
import { buildEditMetricValues, carryProvenance, editSlots, figureChanges, type OldFigure } from "../update-edit-rules";

// What the edit page really sends: stored dates are full ISO strings from the
// API, and "now" is a different day. Synthetic data only.

const NEW_DATE = "2026-11-16T10:00:00.000Z";
const D = "2026-10-05T00:00:00.000Z";

const old: OldFigure[] = [
  { metricDefinitionId: "m1", value: 100, date: new Date(D), via: "marge", quote: "revenue was 100", enteredById: null, origin: "email" },
  { metricDefinitionId: "m2", value: "50.5", date: new Date(D), via: "marge", quote: "50.5 users", enteredById: null, origin: "attachment" },
];
const stored = [
  { id: "v1", date: D, metricDefinition: { id: "m1" } },
  { id: "v2", date: D, metricDefinition: { id: "m2" } },
];
const defs = [{ id: "m1" }, { id: "m2" }, { id: "m3" }];
const slots = editSlots(stored, defs);

function tagsFor(payload: ReturnType<typeof buildEditMetricValues>) {
  return carryProvenance(
    old,
    payload.map((p) => ({ ...p, date: new Date(p.date) })),
    "admin-1"
  );
}

describe("editSlots", () => {
  it("one slot per stored figure, one empty slot per metric without a figure", () => {
    expect(slots).toEqual([
      { key: "v:v1", metricDefinitionId: "m1", date: D },
      { key: "v:v2", metricDefinitionId: "m2", date: D },
      { key: "new:m3", metricDefinitionId: "m3", date: null },
    ]);
  });

  it("F210: two figures for one metric get two slots, in date order", () => {
    const two = editSlots(
      [
        { id: "b", date: "2026-10-31T00:00:00.000Z", metricDefinition: { id: "m1" } },
        { id: "a", date: "2026-09-30T00:00:00.000Z", metricDefinition: { id: "m1" } },
      ],
      [{ id: "m1" }]
    );
    expect(two.map((s) => s.key)).toEqual(["v:a", "v:b"]);
  });

  it("a stored figure whose metric is not in the list still gets a slot", () => {
    expect(editSlots(stored, []).map((s) => s.key)).toEqual(["v:v1", "v:v2"]);
  });
});

describe("buildEditMetricValues", () => {
  it("keeps the stored date for unchanged figures", () => {
    const out = buildEditMetricValues(slots, { "v:v1": "100", "v:v2": "50.5" }, NEW_DATE);
    expect(out.map((o) => o.date)).toEqual([D, D]);
    expect(out.map((o) => o.value)).toEqual([100, 50.5]);
  });

  it("gives a metric with no stored figure the new date", () => {
    const out = buildEditMetricValues(slots, { "v:v1": "100", "new:m3": "7" }, NEW_DATE);
    expect(out.find((o) => o.metricDefinitionId === "m3")?.date).toBe(NEW_DATE);
    expect(out.find((o) => o.metricDefinitionId === "m1")?.date).toBe(D);
  });

  it("drops empty values", () => {
    const out = buildEditMetricValues(slots, { "v:v1": "  ", "v:v2": "50.5" }, NEW_DATE);
    expect(out.map((o) => o.metricDefinitionId)).toEqual(["m2"]);
  });

  it("F210: both figures for one metric are sent back, each with its own date", () => {
    const two = editSlots(
      [
        { id: "a", date: "2026-09-30T00:00:00.000Z", metricDefinition: { id: "m1" } },
        { id: "b", date: "2026-10-31T00:00:00.000Z", metricDefinition: { id: "m1" } },
      ],
      [{ id: "m1" }]
    );
    expect(buildEditMetricValues(two, { "v:a": "10", "v:b": "12" }, NEW_DATE)).toEqual([
      { metricDefinitionId: "m1", value: 10, date: "2026-09-30T00:00:00.000Z" },
      { metricDefinitionId: "m1", value: 12, date: "2026-10-31T00:00:00.000Z" },
    ]);
  });

  it("a text-only save keeps every tag", () => {
    const tags = tagsFor(buildEditMetricValues(slots, { "v:v1": "100", "v:v2": "50.5" }, NEW_DATE));
    expect(tags.map((t) => t.via)).toEqual(["marge", "marge"]);
    expect(tags.map((t) => t.origin)).toEqual(["email", "attachment"]);
  });

  it("changing one number drops only that tag; its date stays stored", () => {
    const payload = buildEditMetricValues(slots, { "v:v1": "120", "v:v2": "50.5" }, NEW_DATE);
    expect(payload[0].date).toBe(D);
    const tags = tagsFor(payload);
    expect(tags[0]).toEqual({ via: null, quote: null, enteredById: "admin-1", origin: null });
    expect(tags[1].via).toBe("marge");
  });
});

describe("figureChanges (audit counts)", () => {
  const at = new Date(D);
  it("unchanged figures are kept; nothing added or removed", () => {
    expect(figureChanges(old, [{ metricDefinitionId: "m1", value: 100, date: at }, { metricDefinitionId: "m2", value: 50.5, date: at }])).toEqual({
      kept: 2, added: 0, removed: 0, addedDefinitionIds: [], removedDefinitionIds: [],
    });
  });
  it("a changed number counts as one removed and one added; a dropped figure as removed", () => {
    expect(figureChanges(old, [{ metricDefinitionId: "m1", value: 120, date: at }])).toEqual({
      kept: 0, added: 1, removed: 2, addedDefinitionIds: ["m1"], removedDefinitionIds: ["m1", "m2"],
    });
  });
  it("two equal figures for one metric are matched one to one", () => {
    const twin = [old[0], { ...old[0] }];
    expect(figureChanges(twin, [{ metricDefinitionId: "m1", value: 100, date: at }]).removed).toBe(1);
  });
});
