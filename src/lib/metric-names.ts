// Part 46 — metric name memory. Pure helpers shared by the remove-metric
// route, the add-metric route and Marge's metric filter (WS174).

/** Kinds of MetricNameRule row (prisma/schema.prisma). */
export const RULE_KINDS = {
  NOT_TRACKED: "NOT_TRACKED",
  SAME_AS: "SAME_AS",
  /** portfolio only: an admin undid a learned entry (WS177) */
  TRACKED: "TRACKED",
} as const;
export type RuleKind = (typeof RULE_KINDS)[keyof typeof RULE_KINDS];

/** Why a rule row exists. */
export const RULE_REASONS = {
  REMOVED: "removed",
  MANUAL: "manual",
  LEARNED: "learned",
} as const;

/** What an admin can ask Molly to remember when removing a metric. */
export const REMEMBER_CHOICES = ["not_tracked", "same_as"] as const;
export type RememberChoice = (typeof REMEMBER_CHOICES)[number];
export const isRememberChoice = (v: unknown): v is RememberChoice =>
  typeof v === "string" && (REMEMBER_CHOICES as readonly string[]).includes(v);

/** The three choices in the admin "Remove metric" dialog. */
export type RemoveChoice = RememberChoice | "just_remove";

/** Marge-filed figures suggest Molly picked up something that isn't a metric. */
export function defaultRemoveChoice(values: readonly { via?: string | null }[]): RemoveChoice {
  return values.some((v) => v.via === "marge") ? "not_tracked" : "just_remove";
}

/** The DELETE body for a choice; null = no body (today's behaviour). */
export function removeRequestBody(choice: RemoveChoice, sameAsId: string | null): string | null {
  if (choice === "not_tracked") return JSON.stringify({ remember: "not_tracked" });
  if (choice === "same_as") return JSON.stringify({ remember: "same_as", sameAsId });
  return null;
}

/**
 * The key rules match on (JC-MN-B): NFKC, lower case, text in parentheses
 * dropped, anything not a letter or digit becomes a space, spaces collapsed.
 * "Amount Raised (USD)" and "amount raised" give the same key.
 */
export function metricNameKey(name: string): string {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Part 46 (WS174.1). The fixed fundraising list, matched on metricNameKey(name).
 * Conservative on purpose: DFS portfolio companies are financial-services
 * businesses, so "funding", "investments", "loans", "deposits" or "disbursed"
 * alone are NOT on it, and neither are cash, burn or runway. Changed only by a
 * commit. Used by Marge's metric filter and metrics_list; keep this file free
 * of zod and the database, because browser components import it.
 */
export const FUNDRAISING_PATTERNS: readonly RegExp[] = [
  /\b(amount|capital|money|cash|equity|debt|funds?|total)\s+raised\b/,
  /^rais(e|ed|ing)\b/, // "Raised", "Raise to date"
  /\bfund ?rais(e|ed|ing)\b/,
  /\b(round|raise|ticket)\s+size\b/,
  /\b(pre|post)\s?money\b/,
  /\bvaluation( cap)?\b/,
  /\b(investment|investor|capital|lp)\s+commitments?\b/,
  /\bcommitted\s+capital\b/,
  /\b(soft|hard)\s+(commit(ment)?s?|circled?)\b/,
  /\bterm\s?sheets?\b/,
  /\bsafe\s+(notes?|round|raised)\b/,
  /\bconvertible\s+notes?\b/,
  /\b(pre seed|seed|series [a-f]|bridge)\s+(round|raise|funding)\b/,
  /\btotal\s+funding\b/,
  /\bfunding\s+(raised|round|secured|to date)\b/,
];

/**
 * Part 46 (WS177.2). One plain example per pattern above, same order, for the
 * read-only "Built in" list in Settings. A test keeps the two in step.
 */
export const FUNDRAISING_EXAMPLES: readonly string[] = [
  "Amount raised",
  "Raised to date",
  "Fundraising",
  "Round size",
  "Post-money",
  "Valuation",
  "Investment commitments",
  "Committed capital",
  "Soft commitments",
  "Term sheets",
  "SAFE notes",
  "Convertible notes",
  "Seed round",
  "Total funding",
  "Funding secured",
];

/** True when a metric name looks like fundraising rather than a startup metric. */
export const isFundraisingName = (name: string): boolean => {
  const key = metricNameKey(name);
  return FUNDRAISING_PATTERNS.some((p) => p.test(key));
};
