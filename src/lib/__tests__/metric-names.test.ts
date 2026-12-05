import { describe, it, expect } from "vitest";
import { metricNameKey, isRememberChoice, defaultRemoveChoice, removeRequestBody, isFundraisingName, FUNDRAISING_PATTERNS, FUNDRAISING_EXAMPLES } from "@/lib/metric-names";
import { readFileSync } from "fs";
import { join } from "path";

describe("metric-names.ts stays browser-safe", () => {
  it("imports nothing (no zod, no database): client components import it", () => {
    const code = readFileSync(join(process.cwd(), "src/lib/metric-names.ts"), "utf8");
    expect(code).not.toMatch(/^import /m);
    expect(code).not.toMatch(/require\(|import\(/);
  });
});

describe("remove dialog helpers", () => {
  it("defaults to 'not tracked' when any figure came from Marge", () => {
    expect(defaultRemoveChoice([{ via: null }, { via: "marge" }])).toBe("not_tracked");
    expect(defaultRemoveChoice([{ via: null }, {}])).toBe("just_remove");
    expect(defaultRemoveChoice([])).toBe("just_remove");
  });
  it("'just remove' sends no body (today's behaviour)", () => {
    expect(removeRequestBody("just_remove", null)).toBeNull();
    expect(JSON.parse(removeRequestBody("not_tracked", null)!)).toEqual({ remember: "not_tracked" });
    expect(JSON.parse(removeRequestBody("same_as", "d2")!)).toEqual({ remember: "same_as", sameAsId: "d2" });
  });
});

describe("metricNameKey", () => {
  it("ignores case, units in parentheses and punctuation", () => {
    expect(metricNameKey("Amount Raised (USD)")).toBe("amount raised");
    expect(metricNameKey("amount raised")).toBe("amount raised");
    expect(metricNameKey("  Amount   raised ")).toBe("amount raised");
    expect(metricNameKey("Pre-money valuation")).toBe("pre money valuation");
    expect(metricNameKey("Runway (months)")).toBe("runway");
  });
  it("normalises full-width and accented forms (NFKC), keeps letters in any script", () => {
    expect(metricNameKey("ＭＲＲ")).toBe("mrr");
    expect(metricNameKey("Clients_actifs — Nov")).toBe("clients actifs nov");
    expect(metricNameKey("Revenu été")).toBe("revenu été");
  });
  it("keeps digits", () => {
    expect(metricNameKey("Users (30d) / D30")).toBe("users d30");
  });
  it("a name that is only punctuation or a parenthesis gives an empty key", () => {
    expect(metricNameKey("(USD)")).toBe("");
    expect(metricNameKey("—")).toBe("");
  });
});

describe("isFundraisingName (WS174.1)", () => {
  it("matches the brief's examples and the common fundraising names", () => {
    for (const name of [
      "Amount raised",
      "Amount Raised (USD)",
      "Round size",
      "Investment commitments",
      "Investor commitment",
      "Pre-money valuation",
      "Post money",
      "Valuation cap",
      "Raised",
      "Raise to date",
      "Fundraising",
      "Fund raise",
      "Total funds raised",
      "Capital raised",
      "Committed capital",
      "Soft commits",
      "Hard circled",
      "Term sheet",
      "Term sheets signed",
      "SAFE notes",
      "Convertible note",
      "Seed round",
      "Series A raise",
      "Bridge funding",
      "Pre-seed round",
      "Total funding",
      "Funding raised",
      "Funding to date",
      "LP commitments",
    ]) {
      expect(isFundraisingName(name), name).toBe(true);
    }
  });
  it("leaves real startup and lending metrics alone", () => {
    for (const name of [
      "MRR",
      "Cash in bank",
      "Monthly burn",
      "Runway (months)",
      "Loans disbursed",
      "Funding volume",
      "Active users",
      "GMV",
      "Deposits",
      "Investments",
      "Revenue",
      "Cash",
      "Churn",
      "Gross margin",
      "Loan book",
      "Disbursed amount",
      "Amount disbursed",
    ]) {
      expect(isFundraisingName(name), name).toBe(false);
    }
  });
  it("every pattern is tested against the key, not the raw name", () => {
    expect(FUNDRAISING_PATTERNS.length).toBeGreaterThan(0);
    expect(isFundraisingName("ROUND-SIZE")).toBe(true);
    expect(isFundraisingName("Round size (USD m)")).toBe(true);
  });
  it("WS177: the Settings 'Built in' examples stay in step with the patterns, one each, in order", () => {
    expect(FUNDRAISING_EXAMPLES).toHaveLength(FUNDRAISING_PATTERNS.length);
    FUNDRAISING_EXAMPLES.forEach((x, i) => {
      expect(FUNDRAISING_PATTERNS[i].test(metricNameKey(x)), `${x} → pattern ${i}`).toBe(true);
    });
  });
});

describe("isRememberChoice", () => {
  it("accepts only the two remember choices", () => {
    expect(isRememberChoice("not_tracked")).toBe(true);
    expect(isRememberChoice("same_as")).toBe(true);
    expect(isRememberChoice("NOT_TRACKED")).toBe(false);
    expect(isRememberChoice(undefined)).toBe(false);
  });
});
