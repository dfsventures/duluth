// B-360: the one payload shape POST /api/companies/[id]/updates reads for
// metric figures. Shared by the founder and admin "Create update" composers so
// they cannot drift apart again (the admin page once sent `metricValues`
// without a date and every figure was silently dropped).
// Pure (no db): imported by client pages and API routes alike.

import { periodWindow } from "@/lib/founder-updates";

export interface UpdateMetricEntry {
  metricDefinitionId: string;
  value: number;
  date: string;
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Part 47 (JC-TF-D): the last day of `month` (YYYY-MM) when a figure is tied to an earlier month, accepted
 * only if it is not after `fallback` and not more than 24 months before it; otherwise `fallback`.
 * Both dates are YYYY-MM-DD. Moved here from text-figure-actions.ts (B-366) so metric boxes share it.
 */
export function figureDate(month: string | null, fallback: string): string {
  if (!month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return fallback;
  const [y, m] = month.split("-").map(Number);
  const last = ymd(new Date(Date.UTC(y, m, 0)));
  const def = new Date(`${fallback}T00:00:00.000Z`);
  const floor = ymd(new Date(Date.UTC(def.getUTCFullYear(), def.getUTCMonth() - 24, def.getUTCDate())));
  return last <= fallback && last >= floor ? last : fallback;
}

/**
 * B-366 (F209): the date a metric-box figure is recorded on. When the update's period can be read
 * (2026, 2026-H2, 2026-Q3, 2026-09 — the same `periodWindow` Part 47 uses) and has already ended, the
 * figure is dated the period's last day, under the same rule as a figure read from the text (`figureDate`:
 * not after today, not more than 24 months back). Otherwise — free-text period, a period still running —
 * it is dated now, as before.
 */
export function periodFigureDate(period: string | null | undefined, now: Date = new Date()): string {
  const window = period ? periodWindow(period.trim()) : null;
  if (!window) return now.toISOString();
  const today = ymd(now);
  const picked = figureDate(ymd(window.end).slice(0, 7), today);
  return picked === today ? now.toISOString() : `${picked}T00:00:00.000Z`;
}

export function buildUpdateMetricEntries(
  inputs: Record<string, string>,
  period?: string | null,
  now: Date = new Date()
): UpdateMetricEntry[] {
  const date = periodFigureDate(period, now);
  return Object.entries(inputs)
    .filter(([, val]) => val.trim() !== "")
    .map(([metricDefinitionId, value]) => ({
      metricDefinitionId,
      value: parseFloat(value),
      date,
    }));
}

/**
 * B-360 / B-366: the checks both POST /api/companies/[id]/updates and PATCH /api/updates/[id] apply to
 * metric figures before writing anything. Returns the error message to send with a 400, or null.
 * Wording reuses the single-value metric route's errors.
 */
export function metricEntriesError(entries: unknown[]): string | null {
  for (const raw of entries) {
    const m = raw as { metricDefinitionId?: unknown; value?: unknown; date?: unknown } | null;
    if (typeof m?.value !== "number" || !Number.isFinite(m.value)) return "Value is required";
    if (!m.date) return "Date is required";
    if (Number.isNaN(new Date(m.date as string).getTime())) return "Invalid date.";
  }
  return null;
}
