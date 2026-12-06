import { describe, it, expect } from "vitest";
import { normalizeCompanyName } from "@/lib/portco-match";
import {
  PIPELINE_COMMON_WORDS,
  PIPELINE_ERRORS,
  PIPELINE_LIMITS,
  cleanNotes,
  companyNameKey,
  namesClose,
  decisionAtFromAudit,
  droppedAgain,
  isSlackLink,
  timeInStage,
  validateCompanyName,
  validateDeckUrl,
} from "@/lib/pipeline";

// B-173 rev 3 (WS180.6): the pure pipeline rules.

describe("limits", () => {
  it("match the plan (JC-PL-G)", () => {
    expect(PIPELINE_LIMITS).toMatchObject({ companyName: 200, notes: 1000, dropSummary: 600, broughtByName: 100, url: 2000 });
  });
  it("company name: trimmed, one line, 1-200", () => {
    expect(validateCompanyName("  Acme \n Labs ")).toEqual({ ok: true, value: "Acme Labs" });
    expect(validateCompanyName("")).toEqual({ ok: false, error: PIPELINE_ERRORS.companyName });
    expect(validateCompanyName("x".repeat(201)).ok).toBe(false);
    expect(validateCompanyName(42).ok).toBe(false);
  });
});

describe("links", () => {
  it("Slack host check (JC-PL-H)", () => {
    expect(isSlackLink("https://example.slack.com/files/U000/F000/deck.pdf")).toBe(true);
    expect(isSlackLink("https://slack.com/x")).toBe(true);
    expect(isSlackLink("http://example.slack.com/x")).toBe(false);
    expect(isSlackLink("https://slack.com.example.com/x")).toBe(false);
    expect(isSlackLink("https://notslack.com/x")).toBe(false);
    expect(isSlackLink("not a link")).toBe(false);
  });
  it("deck link: https only, empty is null", () => {
    expect(validateDeckUrl(" https://example.com/deck.pdf ")).toEqual({ ok: true, value: "https://example.com/deck.pdf" });
    expect(validateDeckUrl("")).toEqual({ ok: true, value: null });
    expect(validateDeckUrl(null)).toEqual({ ok: true, value: null });
    expect(validateDeckUrl("http://example.com")).toEqual({ ok: false, error: PIPELINE_ERRORS.deckUrl });
    expect(validateDeckUrl("javascript:alert(1)").ok).toBe(false);
    expect(validateDeckUrl("https://exa mple.com").ok).toBe(false);
  });
});

describe("notes cleaning", () => {
  it("trims, folds CRLF, drops control characters but keeps line breaks, collapses blank runs", () => {
    expect(cleanNotes("  a\r\nb\u0007\n\n\n\nc\t d  ")).toEqual({ ok: true, value: "a\nb\n\nc  d" });
    expect(cleanNotes("   ")).toEqual({ ok: true, value: null });
    expect(cleanNotes(undefined)).toEqual({ ok: true, value: null });
  });
  it("caps at 1,000 (or the given max) and refuses non-text", () => {
    expect(cleanNotes("x".repeat(1000)).ok).toBe(true);
    expect(cleanNotes("x".repeat(1001))).toEqual({ ok: false, error: PIPELINE_ERRORS.notes });
    expect(cleanNotes("x".repeat(601), PIPELINE_LIMITS.dropSummary).ok).toBe(false);
    expect(cleanNotes(5).ok).toBe(false);
  });
});

describe("timeInStage", () => {
  const now = new Date("2026-12-03T12:00:00Z");
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const H = 3_600_000;
  const D = 24 * H;
  it("null when the stage time or the stage is unknown", () => {
    expect(timeInStage(null, "IN_PROGRESS", now)).toBeNull();
    expect(timeInStage(ago(D), null, now)).toBeNull();
  });
  it("hours, days to 14, weeks, then months, with the stage label", () => {
    expect(timeInStage(ago(10 * 60_000), "IN_PROGRESS", now)).toBe("<1 h in Evaluating");
    expect(timeInStage(ago(5 * H), "IN_PROGRESS", now)).toBe("5 h in Evaluating");
    expect(timeInStage(ago(3 * D), "MEMO", now)).toBe("3 d in Writing memo");
    expect(timeInStage(ago(21 * D), "IN_PROGRESS", now)).toBe("3 wk in Evaluating");
    expect(timeInStage(ago(95 * D), "LATER", now)).toBe("3 mo in Later");
  });
});

describe("dropped again and the backfill rule", () => {
  it("shows only when the last drop came after the stage time", () => {
    expect(droppedAgain({ lastDroppedAt: null, decisionAt: "2026-12-01T00:00:00.000Z" })).toBe(false);
    expect(droppedAgain({ lastDroppedAt: "2026-12-02T00:00:00.000Z", decisionAt: "2026-12-01T00:00:00.000Z" })).toBe(true);
    expect(droppedAgain({ lastDroppedAt: "2026-11-30T00:00:00.000Z", decisionAt: "2026-12-01T00:00:00.000Z" })).toBe(false);
  });
  it("decisionAtFromAudit: newest row for this memo whose `to` is the current stage, else null", () => {
    const rows = [
      { targetId: "m1", metadata: { to: "LATER" }, createdAt: new Date("2026-01-01") },
      { targetId: "m1", metadata: { to: "MEMO" }, createdAt: new Date("2026-02-01") },
      { targetId: "m1", metadata: { to: "LATER" }, createdAt: new Date("2026-03-01") },
      { targetId: "m2", metadata: { to: "LATER" }, createdAt: new Date("2026-04-01") },
    ];
    expect(decisionAtFromAudit({ id: "m1", decision: "LATER" }, rows)).toEqual(new Date("2026-03-01"));
    expect(decisionAtFromAudit({ id: "m1", decision: "PASSED" }, rows)).toBeNull();
    expect(decisionAtFromAudit({ id: "m1", decision: null }, rows)).toBeNull();
  });
});

describe("close names (WS184, Q169 A)", () => {
  const n = normalizeCompanyName;
  it.each([
    ["acme protocol", "acme"],
    ["acme labs", "acme ai"],
    ["acme protocol", "acme labs"],
    ["acme", "acme pay"],
    ["Acmé Protocol", "acme"],
  ])("close: %s / %s", (a, b) => {
    expect(namesClose(n(a), n(b))).toBe(true);
    expect(namesClose(n(b), n(a))).toBe(true);
  });

  it.each([
    ["acme", "acme"], // equal
    ["acmepay", "acme pay"], // spaces only: exact, not close (Q173 A)
    ["acme-x", "acmex"], // punctuation only: exact
    ["acmé", "acme"], // accents only: exact
    ["open labs", "open protocol"],
    ["the acme", "the example"],
    ["ai", "ai labs"],
    ["acme", "example acme"], // no anywhere-rule
    ["ab one", "ab two"], // a first word under 3 letters is never distinctive
    ["", "acme"],
  ])("not close: %s / %s", (a, b) => {
    expect(namesClose(n(a), n(b))).toBe(false);
  });

  it("the common-word list holds the plan's descriptors and first words", () => {
    for (const w of ["protocol", "labs", "ai", "open", "the", "smart", "pay"]) expect(PIPELINE_COMMON_WORDS.has(w)).toBe(true);
    expect(PIPELINE_COMMON_WORDS.has("acme")).toBe(false);
  });
});

describe("the exact-match key (WS184, Q173 A)", () => {
  const key = (s: string) => companyNameKey(normalizeCompanyName(s));
  it("ignores spaces, hyphens, punctuation, accents and case; keeps the legal-suffix rule", () => {
    for (const s of ["Acme X", "AcmeX", "Acme-X", "acme.x", "ACME  x", "Acme X Inc."]) expect(key(s), s).toBe("acmex");
    expect(key("Café Example")).toBe(key("Cafe Example"));
    expect(key("Café Example")).toBe(key("Café Example")); // decomposed accent
    expect(key("Ｅｘａｍｐｌｅ")).toBe("example"); // full-width letters (NFKD)
  });
  it("different names stay different; no letters or digits is empty", () => {
    expect(key("Acme X")).not.toBe(key("Acme Y"));
    expect(key("!!!")).toBe("");
  });
});
