import { describe, it, expect } from "vitest";
import { isAllowedUri } from "@tiptap/extension-link";
import { normaliseLinkInput, LINK_ERROR_MESSAGE } from "@/lib/editor-link";
import { sanitizeBroadcastHtml } from "@/lib/broadcast-html";

const href = (raw: string | null) => {
  const r = normaliseLinkInput(raw);
  return r.kind === "set" ? r.href : r.kind;
};

describe("normaliseLinkInput (B-412)", () => {
  it("keeps the approved error wording", () => {
    expect(LINK_ERROR_MESSAGE).toBe("That doesn't look like a web address.");
  });

  it("Cancel does nothing; empty input unlinks", () => {
    expect(normaliseLinkInput(null)).toEqual({ kind: "cancel" });
    expect(normaliseLinkInput("")).toEqual({ kind: "unlink" });
    expect(normaliseLinkInput("   ")).toEqual({ kind: "unlink" });
  });

  it("adds https:// to a schemeless host", () => {
    expect(href("example.com")).toBe("https://example.com");
    expect(href("www.example.com")).toBe("https://www.example.com");
    expect(href("example.com/a/b?x=1&y=2#top")).toBe("https://example.com/a/b?x=1&y=2#top");
    expect(href("example.com:8080/x")).toBe("https://example.com:8080/x");
    expect(href("//example.com/x")).toBe("https://example.com/x");
  });

  it("trims surrounding whitespace", () => {
    expect(href("example.com ")).toBe("https://example.com");
    expect(href("  https://example.com/x\n")).toBe("https://example.com/x");
  });

  it("keeps http, https, mailto and tel as typed", () => {
    expect(href("https://example.com/a?b=1")).toBe("https://example.com/a?b=1");
    expect(href("http://example.com")).toBe("http://example.com");
    expect(href("HTTPS://Example.com")).toBe("HTTPS://Example.com");
    expect(href("mailto:someone@example.com")).toBe("mailto:someone@example.com");
    expect(href("tel:+15550100")).toBe("tel:+15550100");
  });

  it("rejects dangerous or unsupported schemes", () => {
    expect(href("javascript:alert(1)")).toBe("invalid");
    expect(href("JavaScript:alert(1)")).toBe("invalid");
    expect(href("data:text/html;base64,AAA")).toBe("invalid");
    expect(href("ftp://example.com")).toBe("invalid");
  });

  it("rejects text with spaces and things that aren't addresses", () => {
    expect(href("example .com")).toBe("invalid");
    expect(href("not a link")).toBe("invalid");
    expect(href("https://")).toBe("invalid");
    expect(href("hello")).toBe("invalid");
    expect(href("https://.com")).toBe("invalid");
    expect(href("mailto:")).toBe("invalid");
    expect(href("tel:abc")).toBe("invalid");
  });

  it("everything it accepts is also accepted by TipTap's Link", () => {
    for (const raw of ["example.com", "http://example.com", "mailto:someone@example.com", "tel:+15550100"]) {
      expect(isAllowedUri(href(raw))).toBeTruthy();
    }
  });

  it("a normalised link survives the broadcast email/share-page sanitiser", () => {
    const out = sanitizeBroadcastHtml(
      `<p><a target="_blank" rel="noopener noreferrer nofollow" class="text-primary underline" href="${href("example.com/a")}">x</a></p>`
    );
    expect(out).toBe('<p><a href="https://example.com/a" target="_blank" rel="noopener noreferrer">x</a></p>');
  });
});
