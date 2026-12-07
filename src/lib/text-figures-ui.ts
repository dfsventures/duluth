// Part 47 (WS187). Pure rules behind the figures panel: which rows start ticked (Q179) and what Record sends.
import type { FigureRow } from "@/lib/text-figure-actions";

/** Per-row state the writer can change. `recordAs` = a definition id chosen in "Record as" (WS187.1a), or "". */
export interface RowEdit {
  ticked: boolean;
  value: string;
  date: string;
  recordAs: string;
}

/**
 * Q179 (A): figures for metrics the company already tracks start ticked; new metrics start unticked; a unit
 * that disagrees with the metric's starts unticked (JC-TF-I). Rows that can't be recorded are never ticked.
 */
export function initialEdit(row: FigureRow): RowEdit {
  return {
    ticked: row.tickable && row.outcome.kind === "adds_to" && !row.unitMismatch,
    value: String(row.value),
    date: row.date,
    recordAs: "",
  };
}

export const parseEditedValue = (s: string): number | null => {
  if (!s.trim()) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

/** The ticked, recordable rows as the Record route expects them. */
export function buildRecordPayload(rows: FigureRow[], edits: Record<string, RowEdit>): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const r of rows) {
    const e = edits[r.key];
    if (!r.tickable || !e?.ticked) continue;
    const value = parseEditedValue(e.value);
    if (value === null || !/^\d{4}-\d{2}-\d{2}$/.test(e.date)) continue;
    const definitionId = e.recordAs || r.definitionId;
    out.push({
      ...(definitionId ? { definitionId } : { name: r.name }),
      unit: r.unit,
      value,
      date: e.date,
      quote: r.quote,
    });
  }
  return out;
}
