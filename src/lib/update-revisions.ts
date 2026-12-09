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

// ─── Part 49 (WS193): the history list ─────────────────────

type Pair<T> = { before: T; after: T };

export type HistoryEntry =
  | {
      kind: "edit";
      at: string;
      by: string;
      changed: RevisionField[];
      title: Pair<string>;
      period: Pair<string>;
      body: Pair<string>;
      figures: Pair<FigureSnapshot[]>;
    }
  | { kind: "edit_untracked"; at: string; by: string }
  | { kind: "figures_recorded"; at: string; by: string; count: number }
  | { kind: "figure_deleted"; at: string; by: string };

export type RevisionRow = {
  createdAt: Date;
  editedByEmail: string;
  editedBy: { name: string | null; email: string } | null;
  changed: string[];
  titleBefore: string;
  titleAfter: string | null;
  periodBefore: string;
  periodAfter: string | null;
  bodyBefore: string;
  bodyAfter: string | null;
  figuresBefore: unknown;
  figuresAfter: unknown;
};

export type HistoryAuditRow = {
  action: string;
  createdAt: Date;
  actorId: string | null;
  actorEmail: string;
  metadata: unknown;
};

const FIELDS: RevisionField[] = ["title", "period", "body", "figures"];
const asFigures = (v: unknown): FigureSnapshot[] => (Array.isArray(v) ? (v as FigureSnapshot[]) : []);
const meta = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/**
 * Revision rows plus the older audit rows (JC-EH-I), newest first. "after" is filled with "before" for an
 * unchanged field, so the client never guesses. An UPDATE_EDITED row that points at a revision is not
 * listed twice; one for a draft-time edit (wasPublished false) isn't an edit of the published update.
 * `names` maps an audit actorId to the user's name (falls back to actorEmail).
 */
export function mergeHistory(
  updateId: string,
  revisions: RevisionRow[],
  auditRows: HistoryAuditRow[],
  names: Map<string, string | null>
): HistoryEntry[] {
  const out: HistoryEntry[] = revisions.map((r) => {
    const figuresBefore = asFigures(r.figuresBefore);
    return {
      kind: "edit" as const,
      at: r.createdAt.toISOString(),
      by: r.editedBy?.name || r.editedBy?.email || r.editedByEmail,
      changed: FIELDS.filter((f) => r.changed.includes(f)),
      title: { before: r.titleBefore, after: r.titleAfter ?? r.titleBefore },
      period: { before: r.periodBefore, after: r.periodAfter ?? r.periodBefore },
      body: { before: r.bodyBefore, after: r.bodyAfter ?? r.bodyBefore },
      figures: { before: figuresBefore, after: r.figuresAfter == null ? figuresBefore : asFigures(r.figuresAfter) },
    };
  });

  for (const a of auditRows) {
    const m = meta(a.metadata);
    const at = a.createdAt.toISOString();
    const by = (a.actorId ? names.get(a.actorId) : null) || a.actorEmail;
    if (a.action === "UPDATE_EDITED") {
      if (m.revisionId || m.wasPublished !== true) continue;
      out.push({ kind: "edit_untracked", at, by });
    } else if (a.action === "UPDATE_FIGURES_RECORDED") {
      out.push({ kind: "figures_recorded", at, by, count: typeof m.written === "number" ? m.written : 0 });
    } else if (a.action === "METRIC_VALUE_DELETED") {
      if (m.updateId !== updateId) continue; // the query filters this too; never list another update's figure
      out.push({ kind: "figure_deleted", at, by });
    }
  }

  return out.sort((x, y) => y.at.localeCompare(x.at));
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
