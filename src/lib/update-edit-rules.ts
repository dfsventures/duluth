// Who may edit an update, and how figure provenance survives an edit.
// Pure so the API route and the page share one rule.

export const EDIT_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;
const EMAIL_SOURCE = "EMAIL_VIA_MARGE";

export type EditableUpdate = {
  status: string;
  sentAt: Date | string | null;
  source?: string | null;
};

/** Admins may edit a Marge-filed update at any time (Marge backdates sentAt). */
export function isMargeAdminException(u: EditableUpdate, isAdmin: boolean): boolean {
  return isAdmin && u.status === "SENT" && u.source === EMAIL_SOURCE;
}

/** Drafts: yes. Published: within 3 days of sentAt, or the Marge/admin exception. */
export function canEditUpdate(u: EditableUpdate, isAdmin: boolean, now: number = Date.now()): boolean {
  if (u.status === "DRAFT") return true;
  if (u.status !== "SENT") return false;
  if (isMargeAdminException(u, isAdmin)) return true;
  const sentAt = u.sentAt ? new Date(u.sentAt).getTime() : 0;
  return now - sentAt <= EDIT_WINDOW_MS;
}

export type OldFigure = {
  metricDefinitionId: string;
  value: { toString(): string } | number;
  date: Date;
  via: string | null;
  quote: string | null;
  enteredById: string | null;
  origin: string | null;
};

export type ProvenanceFields = {
  via: string | null;
  quote: string | null;
  enteredById: string | null;
  origin: string | null;
};

/**
 * One box in edit mode. B-366 (F210): a box per stored figure (key `v:<valueId>`, its stored date), so an
 * update with two figures for one metric shows two boxes and an edit keeps both; plus one empty box
 * (key `new:<definitionId>`, no date) for each metric with no figure on the update yet.
 */
export type EditSlot = { key: string; metricDefinitionId: string; date: string | null };

/**
 * The edit boxes, in the order of `defs`; a metric's figures in date order. A stored figure whose metric
 * is not in `defs` (the list failed to load) still gets a slot, so saving can never drop it.
 */
export function editSlots(
  figures: { id: string; date: string; metricDefinition: { id: string } }[],
  defs: { id: string }[]
): EditSlot[] {
  const byDef = new Map<string, EditSlot[]>();
  for (const f of [...figures].sort((a, b) => a.date.localeCompare(b.date))) {
    const id = f.metricDefinition.id;
    byDef.set(id, [...(byDef.get(id) ?? []), { key: `v:${f.id}`, metricDefinitionId: id, date: f.date }]);
  }
  const out: EditSlot[] = [];
  for (const d of defs) {
    out.push(...(byDef.get(d.id) ?? [{ key: `new:${d.id}`, metricDefinitionId: d.id, date: null }]));
    byDef.delete(d.id);
  }
  for (const rest of Array.from(byDef.values())) out.push(...rest);
  return out;
}

/**
 * Builds the metricValues payload the edit page PATCHes. A stored figure keeps its
 * stored date (so carryProvenance can match it and the backdated date survives); a
 * new box gets `newDate` (the update's period date, F209). Empty values are dropped.
 */
export function buildEditMetricValues(
  slots: EditSlot[],
  values: Record<string, string>,
  newDate: string
): { metricDefinitionId: string; value: number; date: string }[] {
  return slots
    .filter((s) => (values[s.key] ?? "").trim() !== "")
    .map((s) => ({
      metricDefinitionId: s.metricDefinitionId,
      value: parseFloat(values[s.key]),
      date: s.date ?? newDate,
    }));
}

const dayOf =(d: Date) => d.toISOString().slice(0, 10);
const key = (defId: string, value: unknown, date: Date) =>
  `${defId}|${Number(String(value))}|${dayOf(date)}`;

/**
 * For each re-created figure, find an unchanged old figure (same metric, value,
 * date) and carry its via/quote/enteredById/origin. Otherwise it is the editor's
 * own entry: no tag, enteredById = the editing admin (or null).
 */
export function carryProvenance(
  oldFigures: OldFigure[],
  incoming: { metricDefinitionId: string; value: number | string; date: Date }[],
  editorAdminId: string | null
): ProvenanceFields[] {
  const pool = new Map<string, OldFigure[]>();
  for (const o of oldFigures) {
    const k = key(o.metricDefinitionId, o.value, o.date);
    pool.set(k, [...(pool.get(k) ?? []), o]);
  }
  return incoming.map((n) => {
    const match = pool.get(key(n.metricDefinitionId, n.value, n.date))?.shift();
    if (match) {
      return { via: match.via, quote: match.quote, enteredById: match.enteredById, origin: match.origin };
    }
    return { via: null, quote: null, enteredById: editorAdminId, origin: null };
  });
}

/**
 * B-366 (F212): what an edit did to the update's figures, for the audit row. A figure is "kept" when an
 * old one has the same metric, value and day (the carryProvenance match); everything else old was
 * removed and everything else incoming was added (a changed number counts as one of each).
 * Counts and metric ids only: never values.
 */
export function figureChanges(
  oldFigures: { metricDefinitionId: string; value: unknown; date: Date }[],
  incoming: { metricDefinitionId: string; value: unknown; date: Date }[]
): { kept: number; added: number; removed: number; addedDefinitionIds: string[]; removedDefinitionIds: string[] } {
  const pool = new Map<string, { metricDefinitionId: string }[]>();
  for (const o of oldFigures) {
    const k = key(o.metricDefinitionId, o.value, o.date);
    pool.set(k, [...(pool.get(k) ?? []), o]);
  }
  let kept = 0;
  const added: string[] = [];
  for (const n of incoming) {
    if (pool.get(key(n.metricDefinitionId, n.value, n.date))?.shift()) kept++;
    else added.push(n.metricDefinitionId);
  }
  const removed = Array.from(pool.values()).flat().map((o) => o.metricDefinitionId);
  const uniq = (ids: string[]) => Array.from(new Set(ids));
  return { kept, added: added.length, removed: removed.length, addedDefinitionIds: uniq(added), removedDefinitionIds: uniq(removed) };
}
