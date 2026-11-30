// Part 46 — metric name memory. Pure helpers shared by the remove-metric
// route, the add-metric route and (later) Marge's metric filter.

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
