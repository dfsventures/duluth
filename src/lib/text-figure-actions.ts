// Part 47 (WS186). Preview and record figures read from an update's text, through the SAME evaluateMetrics
// as Marge's update_create, so both paths agree on names, "same as", not tracked and fundraising.
// Recorded figures are written like metric-box figures (no `via`), so they count as the writer's own.
// Audit metadata carries ids and counts only: never the quote or the update's words (Part 45 rule).
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { logAdminAction } from "@/lib/audit";
import type { Actor } from "@/lib/board-actions";
import { evaluateMetrics, monthWindow, FounderUpdateError, type MetricDecision, type MetricFilterOpts } from "@/lib/founder-update-actions";
import { periodWindow } from "@/lib/founder-updates";
import type { MetricInput } from "@/lib/founder-update-validate";
import { UPDATE_SOURCE_EMAIL, type NotTrackedReason } from "@/lib/marge-tools/portco-contract";
import { metricNameKey } from "@/lib/metric-names";
import { canEditUpdate } from "@/lib/update-edit-rules";
import type { SuggestedFigure } from "@/lib/text-figures";

type Client = Prisma.TransactionClient | typeof db;

/** The `origin` a figure recorded from the update's text carries (schema comment on MetricValue.origin). */
export const TEXT_FIGURE_ORIGIN = "update_text";
export const TEXT_FIGURES_FLAG = "TEXT_FIGURES";
/** The 403 sentence of both figure routes (Part 47 wording table). */
export const NOT_AVAILABLE = "Not available for this update.";

export type FigureOutcome =
  | { kind: "adds_to"; metricName: string } // evaluateMetrics "existing" / "new" with write
  | { kind: "new_metric" } // "new_metric"
  | { kind: "already_recorded"; value: number; date: string } // "kept_founder"
  | { kind: "on_this_update"; value: number } // JC-TF-E
  | { kind: "not_tracked"; reason: NotTrackedReason }; // "not_tracked"

export type FigureOutcomeKind = FigureOutcome["kind"];

export interface FigureRow extends SuggestedFigure {
  key: string; // metricNameKey(name)
  date: string; // YYYY-MM-DD (JC-TF-D)
  definitionId: string | null; // the matched metric, when there is one
  outcome: FigureOutcome;
  unitMismatch: { text: string; metric: string } | null; // JC-TF-I
  tickable: boolean; // adds_to | new_metric
}

/** What planFigures reads: a figure from the model (Find) or a ticked row from the browser (Record). */
export interface FigureInput {
  definitionId: string | null;
  name: string | null;
  unit: string | null;
  value: number;
  date: string; // YYYY-MM-DD
  quote: string | null;
}

export interface PlannedFigure {
  input: FigureInput;
  name: string; // display: the matched metric's name, or the figure's own
  definitionId: string | null;
  createDefinition: { name: string; unit: string | null } | null;
  outcome: FigureOutcome;
  unitMismatch: { text: string; metric: string } | null;
  tickable: boolean;
}

export interface UpdateForFigures {
  id: string;
  companyId: string;
  period: string | null;
  sentAt: Date | null;
  createdAt: Date;
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);

// ── the switch (JC-TF-G) ──────────────────────────────────────────────────────────────────
export type TextFiguresMode = "off" | "admins" | "on";
/** Read at call time. Anything but "admins" or "on" (case and spaces ignored) is off. */
export function textFiguresMode(): TextFiguresMode {
  const v = (process.env[TEXT_FIGURES_FLAG] ?? "").trim().toLowerCase();
  return v === "admins" || v === "on" ? v : "off";
}

/**
 * Who may read figures from this update: the switch allows the role; never an email-filed update (Marge
 * already read those); admins any status; a founder only a published update still in its edit window.
 */
export function textFiguresAllowed(
  user: { roles: string[] },
  update: { status: string; sentAt: Date | string | null; source?: string | null }
): boolean {
  const mode = textFiguresMode();
  const isAdmin = user.roles.includes("ADMIN");
  if (mode === "off" || (mode === "admins" && !isAdmin)) return false;
  if (update.source === UPDATE_SOURCE_EMAIL) return false;
  if (isAdmin) return true;
  return update.status === "SENT" && canEditUpdate(update, false);
}

/** Whether the update page should offer the list at all (no model call). */
export function textFiguresAvailable(user: { roles: string[] }, update: { status: string; sentAt: Date | string | null; source?: string | null }): boolean {
  return !!process.env.ANTHROPIC_API_KEY && textFiguresAllowed(user, update);
}

// ── dates and windows (JC-TF-D, F208) ─────────────────────────────────────────────────────
export function defaultFigureDate(update: { sentAt: Date | null; createdAt: Date }): string {
  return ymd(update.sentAt ?? update.createdAt);
}

/**
 * The last day of `month` when the text ties a figure to an earlier month, accepted only if it is not after
 * the default and not more than 24 months before it; otherwise the default.
 */
export function figureDate(month: string | null, fallback: string): string {
  if (!month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return fallback;
  const [y, m] = month.split("-").map(Number);
  const last = ymd(new Date(Date.UTC(y, m, 0)));
  const def = new Date(`${fallback}T00:00:00.000Z`);
  const floor = ymd(new Date(Date.UTC(def.getUTCFullYear(), def.getUTCMonth() - 24, def.getUTCDate())));
  return last <= fallback && last >= floor ? last : fallback;
}

export function windowFor(update: { period: string | null }, date: string): { start: Date; end: Date } {
  return (update.period ? periodWindow(update.period) : null) ?? monthWindow(date);
}

// ── units (JC-TF-I) ───────────────────────────────────────────────────────────────────────
const UNIT_ALIASES: Record<string, string> = { $: "USD", "US$": "USD", "€": "EUR", "£": "GBP", "₦": "NGN", KSH: "KES", "KSH.": "KES" };
const unitKey = (u: string) => {
  const t = u.trim().toUpperCase();
  return UNIT_ALIASES[t] ?? t;
};
export function unitMismatchOf(textUnit: string | null, metricUnit: string | null): { text: string; metric: string } | null {
  if (!textUnit || !metricUnit) return null;
  return unitKey(textUnit) === unitKey(metricUnit) ? null : { text: textUnit, metric: metricUnit };
}

// ── plan (READ ONLY) ──────────────────────────────────────────────────────────────────────
function outcomeOf(d: MetricDecision): FigureOutcome {
  if (d.action === "not_tracked" && d.notTracked) return { kind: "not_tracked", reason: d.notTracked.reason };
  if (d.action === "kept_founder" && d.existing) return { kind: "already_recorded", value: d.existing.value, date: d.existing.date };
  if (d.action === "new_metric") return { kind: "new_metric" };
  return { kind: "adds_to", metricName: d.name };
}

const toMetricInput = (f: FigureInput): MetricInput => ({
  definitionId: f.definitionId ?? null,
  name: f.definitionId ? null : f.name,
  unit: f.unit,
  value: f.value,
  date: f.date,
  quote: f.quote,
  replaceValueId: null, // always null: the "replace" action can't occur here
  origin: null,
});

/**
 * READ ONLY. Each figure with what would happen to it, decided by evaluateMetrics (grouped by window: one
 * group when the period parses), then "one figure per metric per update" (JC-TF-E) on top.
 */
export async function planFigures(
  client: Client,
  update: UpdateForFigures,
  figures: FigureInput[],
  filter: MetricFilterOpts
): Promise<PlannedFigure[]> {
  const onUpdate = await client.metricValue.findMany({
    where: { updateId: update.id },
    select: { metricDefinitionId: true, value: true },
  });
  const onUpdateValue = new Map<string, number>();
  for (const v of onUpdate) if (!onUpdateValue.has(v.metricDefinitionId)) onUpdateValue.set(v.metricDefinitionId, Number(v.value));

  const groups = new Map<string, { window: { start: Date; end: Date }; indexes: number[] }>();
  figures.forEach((f, i) => {
    const w = windowFor(update, f.date);
    const key = `${w.start.toISOString()}|${w.end.toISOString()}`;
    const g = groups.get(key) ?? { window: w, indexes: [] };
    g.indexes.push(i);
    groups.set(key, g);
  });
  const decisions: MetricDecision[] = new Array(figures.length);
  for (const g of Array.from(groups.values())) {
    const ds = await evaluateMetrics(client, update.companyId, g.window, g.indexes.map((i) => toMetricInput(figures[i])), filter);
    ds.forEach((d, j) => (decisions[g.indexes[j]] = d));
  }

  const defs = figures.length
    ? await client.metricDefinition.findMany({ where: { companyId: update.companyId }, select: { id: true, unit: true } })
    : [];
  const unitOf = new Map(defs.map((d) => [d.id, d.unit as string | null]));

  const firstInCall = new Map<string, number>(); // definitionId or "new:" + lower-cased name -> first value
  return figures.map((f, i) => {
    const d = decisions[i];
    let outcome = outcomeOf(d);
    const callKey = d.definitionId ?? (d.action === "not_tracked" ? null : `new:${d.name.toLowerCase()}`);
    if (d.definitionId && onUpdateValue.has(d.definitionId)) {
      outcome = { kind: "on_this_update", value: onUpdateValue.get(d.definitionId)! };
    } else if (callKey && firstInCall.has(callKey) && (outcome.kind === "adds_to" || outcome.kind === "new_metric")) {
      outcome = { kind: "on_this_update", value: firstInCall.get(callKey)! };
    }
    const tickable = outcome.kind === "adds_to" || outcome.kind === "new_metric";
    if (callKey && tickable && !firstInCall.has(callKey)) firstInCall.set(callKey, f.value);
    return {
      input: f,
      name: d.name,
      definitionId: d.definitionId,
      createDefinition: d.createDefinition,
      outcome,
      unitMismatch: d.definitionId ? unitMismatchOf(f.unit, unitOf.get(d.definitionId) ?? null) : null,
      tickable,
    };
  });
}

/** Find: the model's figures as rows for the list. */
export async function previewFigures(
  client: Client,
  update: UpdateForFigures,
  figures: SuggestedFigure[],
  filter: MetricFilterOpts
): Promise<FigureRow[]> {
  const fallback = defaultFigureDate(update);
  const inputs: FigureInput[] = figures.map((f) => ({
    definitionId: null,
    name: f.name,
    unit: f.unit,
    value: f.value,
    date: figureDate(f.month, fallback),
    quote: f.quote,
  }));
  const planned = await planFigures(client, update, inputs, filter);
  return figures.map((f, i) => ({
    ...f,
    key: metricNameKey(f.name),
    date: inputs[i].date,
    definitionId: planned[i].definitionId,
    outcome: planned[i].outcome,
    unitMismatch: planned[i].unitMismatch,
    tickable: planned[i].tickable,
  }));
}

// ── record ────────────────────────────────────────────────────────────────────────────────
export interface RecordedFigures {
  written: number;
  definitionsCreated: number;
  skipped: { name: string; outcome: FigureOutcomeKind }[];
}

export type RecordResult = { ok: true; value: RecordedFigures } | { ok: false; status: 400 | 403 | 404 | 409; error: string };

/**
 * Writes the ticked figures in one transaction, re-planned inside it (a stale preview can't act), under a
 * per-update advisory lock (two clicks, one write). Figures are written like metric-box figures.
 */
export async function recordFigures(
  actor: Actor,
  isAdmin: boolean,
  updateId: string,
  figures: FigureInput[],
  filter: MetricFilterOpts
): Promise<RecordResult> {
  try {
    const out = await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`update-figures:${updateId}`}))`;
      const u = await tx.update.findUnique({
        where: { id: updateId },
        select: { id: true, companyId: true, period: true, sentAt: true, createdAt: true },
      });
      if (!u) throw new FounderUpdateError("Update not found", { status: 404 });
      const rows = await planFigures(tx, u, figures, filter);

      const createdDefs = new Map<string, string>(); // lower-cased name -> id
      const createdDefInfo: { id: string; name: string; unit: string | null }[] = [];
      const valueRows: { valueId: string; definitionId: string; date: string }[] = [];
      const skipped: RecordedFigures["skipped"] = [];
      for (const r of rows) {
        if (!r.tickable) {
          skipped.push({ name: r.name, outcome: r.outcome.kind });
          continue;
        }
        let definitionId = r.definitionId;
        if (!definitionId) {
          const key = r.name.toLowerCase();
          definitionId = createdDefs.get(key) ?? null;
          if (!definitionId) {
            const unit = r.createDefinition?.unit ?? r.input.unit;
            const def = await tx.metricDefinition.create({ data: { companyId: u.companyId, name: r.name, unit }, select: { id: true } });
            definitionId = def.id;
            createdDefs.set(key, def.id);
            createdDefInfo.push({ id: def.id, name: r.name, unit: unit ?? null });
          }
        }
        const v = await tx.metricValue.create({
          data: {
            metricDefinitionId: definitionId,
            value: r.input.value,
            date: new Date(`${r.input.date}T00:00:00.000Z`),
            updateId: u.id,
            ...(isAdmin ? { enteredById: actor.id } : {}), // as POST /api/companies/[id]/updates
            ...(r.input.quote ? { quote: r.input.quote } : {}),
            origin: TEXT_FIGURE_ORIGIN, // no `via`: the writer's own figure, protected like a box figure
          },
          select: { id: true },
        });
        valueRows.push({ valueId: v.id, definitionId, date: r.input.date });
      }
      return { companyId: u.companyId, createdDefInfo, valueRows, skipped };
    });

    for (const def of out.createdDefInfo) {
      await logAdminAction(actor, "METRIC_DEFINITION_CREATED", {
        targetType: "MetricDefinition",
        targetId: def.id,
        metadata: { companyId: out.companyId, definitionId: def.id, name: def.name, unit: def.unit, origin: TEXT_FIGURE_ORIGIN },
      });
    }
    for (const v of out.valueRows) {
      await logAdminAction(actor, "METRIC_VALUE_SET", {
        targetType: "MetricValue",
        targetId: v.valueId,
        metadata: { definitionId: v.definitionId, valueId: v.valueId, date: v.date, updateId, origin: TEXT_FIGURE_ORIGIN },
      });
    }
    await logAdminAction(actor, "UPDATE_FIGURES_RECORDED", {
      targetType: "Update",
      targetId: updateId,
      metadata: {
        companyId: out.companyId,
        updateId,
        written: out.valueRows.length,
        skipped: out.skipped.length,
        definitionsCreated: out.createdDefInfo.length,
      },
    });
    return { ok: true, value: { written: out.valueRows.length, definitionsCreated: out.createdDefInfo.length, skipped: out.skipped } };
  } catch (e) {
    if (e instanceof FounderUpdateError) return { ok: false, status: e.detail.status ?? 400, error: e.message };
    throw e;
  }
}
