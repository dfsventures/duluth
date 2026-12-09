// Part 49 (WS192). What a save of a published update changed, for UpdateRevision. Pure.

export type FigureSnapshot = {
  definitionId: string;
  name: string;
  unit: string | null;
  value: string;
  date: string;
  via: string | null;
  origin: string | null;
};

type FigureRow = {
  metricDefinitionId: string;
  value: { toString(): string } | number;
  date: Date;
  via: string | null;
  origin: string | null;
  metricDefinition: { name: string; unit: string | null };
};

/** Sorted by metric name, then date, so two snapshots of the same figures compare equal. */
export function figureSnapshot(rows: FigureRow[]): FigureSnapshot[] {
  return rows
    .map((r) => ({
      definitionId: r.metricDefinitionId,
      name: r.metricDefinition.name,
      unit: r.metricDefinition.unit,
      value: String(r.value),
      date: new Date(r.date).toISOString(),
      via: r.via,
      origin: r.origin,
    }))
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name) ||
        a.date.localeCompare(b.date) ||
        a.definitionId.localeCompare(b.definitionId) ||
        Number(a.value) - Number(b.value)
    );
}

const figureKey = (f: FigureSnapshot) => `${f.definitionId}|${Number(f.value)}|${f.date.slice(0, 10)}`;

function sameFigures(a: FigureSnapshot[], b: FigureSnapshot[]): boolean {
  if (a.length !== b.length) return false;
  const ka = a.map(figureKey).sort();
  const kb = b.map(figureKey).sort();
  return ka.every((k, i) => k === kb[i]);
}

export type RevisionField = "title" | "period" | "body" | "figures";

export type RevisionDraft = {
  changed: RevisionField[];
  titleAfter: string | null;
  periodAfter: string | null;
  bodyAfter: string | null;
  figuresAfter: FigureSnapshot[] | null;
};

type Version = { title: string; period: string; body: string; figures: FigureSnapshot[] };

/** null when nothing changed (JC-EH-B). Figures compare by metric, value and day (as figureChanges). */
export function revisionDraft(before: Version, after: Version): RevisionDraft | null {
  const changed: RevisionField[] = [];
  if (before.title !== after.title) changed.push("title");
  if (before.period !== after.period) changed.push("period");
  if (before.body !== after.body) changed.push("body");
  const figuresMoved = !sameFigures(before.figures, after.figures);
  if (figuresMoved) changed.push("figures");
  if (changed.length === 0) return null;
  return {
    changed,
    titleAfter: changed.includes("title") ? after.title : null,
    periodAfter: changed.includes("period") ? after.period : null,
    bodyAfter: changed.includes("body") ? after.body : null,
    figuresAfter: figuresMoved ? after.figures : null,
  };
}
