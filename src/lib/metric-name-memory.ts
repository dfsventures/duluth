// Part 46 (WS175) — what a company tracks and doesn't, from MetricNameRule rows.
// Pure (no database). Server-side only: it imports the Marge contract (zod), so
// client components keep importing src/lib/metric-names.ts instead.
// Read by Marge's metrics_list; WS174's filter is meant to read the same.
import { RULE_KINDS, RULE_REASONS } from "@/lib/metric-names";
import {
  PORTCO_SENTENCES,
  type NotTrackedReason,
  type NotTrackedScope,
} from "@/lib/marge-tools/portco-contract";

/** A name removed as "not a metric" at this many companies counts for every company (Q150 A). */
export const LEARNED_MIN_COMPANIES = 2;

/** The MetricNameRule columns the name memory needs. */
export interface NameRuleRow {
  companyId: string | null;
  key: string;
  name: string;
  kind: string;
  definitionId: string | null;
  reason: string | null;
  createdAt: Date;
}

export interface NotTrackedEntry {
  key: string;
  name: string;
  scope: NotTrackedScope;
  reason: NotTrackedReason;
  note: string;
}
export interface SameAsEntry {
  key: string;
  name: string;
  definitionId: string;
}

/** "30 Nov 2026" (UTC), the date style Marge's tools already use. */
const noteDate = (d: Date) =>
  new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, "en");

/**
 * The names Molly won't create as metrics for `companyId`, and the other names
 * of its metrics. `rows` may hold any rule rows (this company's, portfolio-wide
 * and other companies'); `trackedKeys` are the keys of the metrics the company
 * already has, which always win (JC-MN-C) and so are never listed.
 *
 * Precedence per key: the company's own row (SAME_AS or NOT_TRACKED), then a
 * portfolio-wide NOT_TRACKED row, then a learned entry (NOT_TRACKED at
 * LEARNED_MIN_COMPANIES or more companies, unless a portfolio TRACKED row
 * dismissed it). Company entries come first, each group sorted by name.
 */
export function nameMemoryFor(
  companyId: string | null,
  rows: readonly NameRuleRow[],
  trackedKeys: Iterable<string>
): { notTracked: NotTrackedEntry[]; sameAs: SameAsEntry[] } {
  const taken = new Set<string>(trackedKeys);
  const company: NotTrackedEntry[] = [];
  const portfolio: NotTrackedEntry[] = [];
  const sameAs: SameAsEntry[] = [];
  const N = PORTCO_SENTENCES.notTrackedNote;

  if (companyId) {
    for (const r of rows) {
      if (r.companyId !== companyId || !r.key || taken.has(r.key)) continue;
      if (r.kind === RULE_KINDS.SAME_AS && r.definitionId) {
        sameAs.push({ key: r.key, name: r.name, definitionId: r.definitionId });
        taken.add(r.key);
      } else if (r.kind === RULE_KINDS.NOT_TRACKED) {
        const note = r.reason === RULE_REASONS.REMOVED ? N.removedHere(noteDate(r.createdAt)) : N.markedHere(noteDate(r.createdAt));
        company.push({ key: r.key, name: r.name, scope: "company", reason: "removed_here", note });
        taken.add(r.key);
      }
    }
  }

  for (const r of rows) {
    if (r.companyId !== null || !r.key || r.kind !== RULE_KINDS.NOT_TRACKED || taken.has(r.key)) continue;
    portfolio.push({ key: r.key, name: r.name, scope: "portfolio", reason: "not_tracked_portfolio", note: N.portfolio(noteDate(r.createdAt)) });
    taken.add(r.key);
  }

  for (const e of learnedPortfolioEntries(rows)) {
    if (taken.has(e.key)) continue;
    portfolio.push({ key: e.key, name: e.name, scope: "portfolio", reason: "not_tracked_portfolio", note: N.learned });
    taken.add(e.key);
  }

  return { notTracked: [...company.sort(byName), ...portfolio.sort(byName)], sameAs: sameAs.sort(byName) };
}

export interface LearnedEntry {
  key: string;
  /** The newest company row's name. */
  name: string;
  /** Distinct companies that removed it as "not a metric". */
  companyCount: number;
  /** When the newest of those rows was written. */
  lastAt: Date;
}

/**
 * Part 46 (WS177.1, Q150 A). Names removed as "not a metric" at
 * LEARNED_MIN_COMPANIES or more companies, minus keys an admin dismissed with
 * "Track it again" (a portfolio TRACKED row). Computed on read; nothing is
 * copied. Shared by nameMemoryFor (so metrics_list and the filter agree) and
 * the Settings list.
 */
export function learnedPortfolioEntries(rows: readonly NameRuleRow[]): LearnedEntry[] {
  const dismissed = new Set<string>();
  for (const r of rows) {
    if (r.companyId === null && r.key && r.kind === RULE_KINDS.TRACKED) dismissed.add(r.key);
  }
  // Distinct companies per key; the newest row's name is shown.
  const learned = new Map<string, { companies: Set<string>; name: string; at: number }>();
  for (const r of rows) {
    if (r.companyId === null || !r.key || r.kind !== RULE_KINDS.NOT_TRACKED) continue;
    const at = new Date(r.createdAt).getTime();
    const e = learned.get(r.key);
    if (!e) learned.set(r.key, { companies: new Set([r.companyId]), name: r.name, at });
    else {
      e.companies.add(r.companyId);
      if (at > e.at) {
        e.name = r.name;
        e.at = at;
      }
    }
  }
  const out: LearnedEntry[] = [];
  for (const [key, e] of learned) {
    if (e.companies.size < LEARNED_MIN_COMPANIES || dismissed.has(key)) continue;
    out.push({ key, name: e.name, companyCount: e.companies.size, lastAt: new Date(e.at) });
  }
  return out;
}

/** A MetricNameRule row as the Settings list reads it. */
export interface PortfolioRuleRow extends NameRuleRow {
  id: string;
  createdById: string | null;
}

/** One row on Settings → "Not tracked as metrics". */
export interface PortfolioListEntry {
  /** The portfolio row's id; null for a learned entry (nothing is stored for it). */
  id: string | null;
  key: string;
  name: string;
  scope: "portfolio" | "learned";
  /** Learned entries only. */
  companyCount: number | null;
  createdById: string | null;
  createdAt: Date;
}

/**
 * Part 46 (WS177.2). Everything Molly won't track at every company: portfolio
 * NOT_TRACKED rows, then learned entries with no portfolio row of their own,
 * each group sorted by name. `rows` must hold the portfolio rows and every
 * company's NOT_TRACKED rows.
 */
export function portfolioNameList(rows: readonly PortfolioRuleRow[]): PortfolioListEntry[] {
  const portfolio: PortfolioListEntry[] = [];
  const taken = new Set<string>();
  for (const r of rows) {
    if (r.companyId !== null || !r.key || r.kind !== RULE_KINDS.NOT_TRACKED || taken.has(r.key)) continue;
    portfolio.push({ id: r.id, key: r.key, name: r.name, scope: "portfolio", companyCount: null, createdById: r.createdById, createdAt: new Date(r.createdAt) });
    taken.add(r.key);
  }
  const learned: PortfolioListEntry[] = learnedPortfolioEntries(rows)
    .filter((e) => !taken.has(e.key))
    .map((e) => ({ id: null, key: e.key, name: e.name, scope: "learned", companyCount: e.companyCount, createdById: null, createdAt: e.lastAt }));
  return [...portfolio.sort(byName), ...learned.sort(byName)];
}
