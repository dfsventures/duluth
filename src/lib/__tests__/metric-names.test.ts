import { describe, it, expect } from "vitest";
import { metricNameKey, isRememberChoice, defaultRemoveChoice, removeRequestBody } from "@/lib/metric-names";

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

describe("isRememberChoice", () => {
  it("accepts only the two remember choices", () => {
    expect(isRememberChoice("not_tracked")).toBe(true);
    expect(isRememberChoice("same_as")).toBe(true);
    expect(isRememberChoice("NOT_TRACKED")).toBe(false);
    expect(isRememberChoice(undefined)).toBe(false);
  });
});
