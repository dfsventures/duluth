import { describe, it, expect } from "vitest";
import { safeUrl, decodeEntities, escAttr, sanitizeBroadcastHtml } from "@/lib/broadcast-html";
import { sanitizeUpdateHtml } from "@/lib/update-html";
import { sanitizeMemoHtml } from "@/lib/memo-render";

// Link checking shared by the broadcast, update and memo HTML cleaners: the value that is checked
// is the value that is written out.

const SCHEME = ["java", "script"].join("");

const REFUSED: [string, string][] = [
  ["plain other scheme", `${SCHEME}:x()`],
  ["mixed case", `JaVaScRiPt:x()`],
  ["leading spaces", `   ${SCHEME}:x()`],
  ["leading control character", `\u0001${SCHEME}:x()`],
  ["tab inside the scheme", `java\tscript:x()`],
  ["newline inside the scheme", `java\nscript:x()`],
  ["carriage return inside the scheme", `java\rscript:x()`],
  ["decimal reference", `&#106;avascript:x()`],
  ["decimal reference without semicolon", `&#106avascript:x()`],
  ["padded decimal reference", `&#0000106;avascript:x()`],
  ["hex reference", `&#x6A;avascript:x()`],
  ["hex reference without semicolon", `&#x6Aavascript:x()`],
  ["named colon", `${SCHEME}&colon;x()`],
  ["named tab", `java&Tab;script:x()`],
  ["named newline", `java&NewLine;script:x()`],
  ["reference for a tab", `java&#9;script:x()`],
  ["reference for a newline", `java&#x0A;script:x()`],
  ["control character inside the value", `https://exa&#1;mple.com`],
  ["data", "data:text/html;base64,AAAA"],
  ["relative", "/admin"],
  ["protocol relative", "//example.com/x"],
];

describe("safeUrl", () => {
  for (const [name, raw] of REFUSED) {
    it(`refuses: ${name}`, () => {
      expect(safeUrl(raw, true)).toBeNull();
      expect(safeUrl(raw, false)).toBeNull();
    });
  }

  it("accepts http, https and (when allowed) mailto, in any case", () => {
    expect(safeUrl("https://example.com", false)).toBe("https://example.com");
    expect(safeUrl("HTTP://example.com", false)).toBe("HTTP://example.com");
    expect(safeUrl("mailto:jane@example.com", true)).toBe("mailto:jane@example.com");
    expect(safeUrl("mailto:jane@example.com", false)).toBeNull();
  });

  it("returns the decoded, cleaned value it checked", () => {
    expect(safeUrl("  https://example.com/a?b=1&amp;c=2  ", false)).toBe("https://example.com/a?b=1&c=2");
    expect(safeUrl("ht\ttps://example.com", false)).toBe("https://example.com");
    expect(safeUrl("https&colon;//example.com", false)).toBe("https://example.com");
    // leading control characters are trimmed, as URL parsers do
    expect(safeUrl("&#1;https://example.com", false)).toBe("https://example.com");
  });
});

describe("decodeEntities and escAttr", () => {
  it("decodes decimal, hex and named references; leaves unknown names alone", () => {
    expect(decodeEntities("a&#65;&#x42;&amp;&lt;&colon;&unknownname;")).toBe("aAB&<:&unknownname;");
  });
  it("escAttr escapes every ampersand, so the browser reads back the same string", () => {
    expect(escAttr('a&amp;b&c"<>')).toBe("a&amp;amp;b&amp;c&quot;&lt;&gt;");
  });
});

describe("the three cleaners", () => {
  const cleaners: [string, (h: string) => string][] = [
    ["broadcast", sanitizeBroadcastHtml],
    ["update", sanitizeUpdateHtml],
    ["memo", sanitizeMemoHtml],
  ];
  for (const [name, clean] of cleaners) {
    it(`${name}: drops links whose real scheme is not allowed`, () => {
      for (const [, raw] of REFUSED) {
        const out = clean(`<a href="${raw.replace(/"/g, "&quot;")}">t</a>`);
        expect(out, raw).not.toMatch(/href=/);
      }
    });
    it(`${name}: normal https links with a query string come through unchanged`, () => {
      const out = clean('<a href="https://example.com/page?a=1&amp;b=2">t</a>');
      expect(out).toContain('href="https://example.com/page?a=1&amp;b=2"');
      expect(clean(out)).toBe(out);
    });
    it(`${name}: a raw ampersand in a link is escaped once`, () => {
      expect(clean('<a href="https://example.com/?a=1&b=2">t</a>')).toContain('href="https://example.com/?a=1&amp;b=2"');
    });
  }

  it("image alt text with an encoded ampersand is not double-escaped", () => {
    expect(sanitizeUpdateHtml('<img src="https://example.com/a.png" alt="R&amp;D">')).toBe('<img src="https://example.com/a.png" alt="R&amp;D">');
    expect(sanitizeBroadcastHtml('<img src="https://example.com/a.png" alt="R&amp;D">')).toBe('<img src="https://example.com/a.png" alt="R&amp;D">');
  });
});
