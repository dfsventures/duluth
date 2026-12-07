// Part 47 (WS187.2). Every string in the "figures from the update's text" panel, in one place, as approved
// by Joseph (Part 47 wording table). Pure; shared by the panel and its tests.
import type { FigureOutcome } from "@/lib/text-figure-actions";
import type { NotTrackedReason } from "@/lib/marge-tools/portco-contract";

export const formatFigure = (v: number): string => v.toLocaleString("en-US", { maximumFractionDigits: 6 });

export const notTrackedWhyShort: Record<NotTrackedReason, string> = {
  removed_here: "not tracked for this company",
  not_tracked_portfolio: "not tracked as a metric",
  fundraising: "looks like fundraising",
};

export const TF = {
  reading: "Looking for figures in this update…",
  title: (n: number) => (n === 1 ? "Molly found 1 figure in this update" : `Molly found ${n} figures in this update`),
  line: "Tick the ones to record as metrics. Nothing is saved until you do.",
  unitMismatch: (unit: string, metricUnit: string) => `Text says ${unit}; this metric is in ${metricUnit}.`,
  notRecorded: (n: number) => `${n} not recorded`,
  changeDate: "Change date",
  record: (n: number) => (n === 1 ? "Record 1 figure" : `Record ${n} figures`),
  notNow: "Not now",
  tryAgain: "Try again",
  // The table gives "Recorded {n} figures."; the singular follows the title's and button's pattern.
  recorded: (n: number) => (n === 1 ? "Recorded 1 figure." : `Recorded ${n} figures.`),
  skipped: (n: number) => `${n} skipped: already recorded.`,
  none: "No figures found in this update.",
  failed: "Molly couldn't read figures from this update just now.",
  rateLimited: "You've asked for figures several times in the last hour. Try again later.",
  menuItem: "Find figures",
  recordAs: "Record as",
  newMetricOption: (name: string) => `New metric: ${name}`,
} as const;

export function outcomeLabel(o: FigureOutcome): string {
  switch (o.kind) {
    case "adds_to":
      return `Adds to ${o.metricName}`;
    case "new_metric":
      return "New metric";
    case "already_recorded":
      return `Already recorded: ${formatFigure(o.value)} for this period`;
    case "on_this_update":
      return `Already on this update: ${formatFigure(o.value)}`;
    case "not_tracked":
      return `Not recorded: ${notTrackedWhyShort[o.reason]}`;
  }
}

/** The toast after Record: "Recorded N figures." plus " N skipped: already recorded." when any were skipped. */
export function recordedToast(written: number, skipped: number): string {
  return skipped > 0 ? `${TF.recorded(written)} ${TF.skipped(skipped)}` : TF.recorded(written);
}
