import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// B-354 (F76) — the update export HTML (src/lib/pdf.ts) uses DFS brand hex,
// not the old teal / Tailwind slate palette. Mocked db, synthetic data only.

const mockFindUnique = vi.fn();
vi.mock("@/lib/db", () => ({
  db: { update: { findUnique: (...args: unknown[]) => mockFindUnique(...args) } },
}));

import { generateUpdateHTML, PDF_COLORS } from "@/lib/pdf";

const OLD_HEX = ["#3BBFA0", "#64748B", "#E2E8F0", "#F1F5F9", "#E8F4F8", "#1A1A2E"];

beforeEach(() => {
  mockFindUnique.mockReset();
  mockFindUnique.mockResolvedValue({
    id: "update-1",
    title: "Q3 update",
    period: "2026-09",
    body: "<p>Hello <a href=\"https://example.com\">link</a></p><blockquote>Quote</blockquote>",
    company: { name: "Acme", website: "https://example.com" },
    metricValues: [
      { value: 100, date: new Date("2026-09-30"), metricDefinition: { name: "Revenue", unit: "USD" } },
    ],
    documents: [],
  });
});

describe("generateUpdateHTML colours (F76)", () => {
  it("contains none of the old teal/slate hex values", async () => {
    const html = (await generateUpdateHTML("update-1"))!;
    expect(html).toBeTruthy();
    for (const hex of OLD_HEX) {
      expect(html.toUpperCase()).not.toContain(hex);
    }
  });

  it("uses only DFS brand hex values", async () => {
    const html = (await generateUpdateHTML("update-1"))!;
    const allowed = new Set(Object.values(PDF_COLORS).map((h) => h.toUpperCase()));
    const used = html.match(/#[0-9A-Fa-f]{6}\b/g) ?? [];
    expect(used.length).toBeGreaterThan(0);
    for (const hex of used) {
      expect(allowed.has(hex.toUpperCase())).toBe(true);
    }
  });

  it("B-359: escapes metric names and units", async () => {
    mockFindUnique.mockResolvedValue({
      id: "update-1",
      title: "Q3 update",
      period: "2026-09",
      body: "",
      company: { name: "Acme", website: null },
      metricValues: [
        {
          value: 5,
          date: new Date("2026-09-30"),
          metricDefinition: { name: `<b>R&D</b> "spend"`, unit: `<i>&"x"</i>` },
        },
      ],
      documents: [],
    });
    const html = (await generateUpdateHTML("update-1"))!;
    expect(html).toContain("&lt;b&gt;R&amp;D&lt;/b&gt; &quot;spend&quot;");
    expect(html).toContain("5 &lt;i&gt;&amp;&quot;x&quot;&lt;/i&gt;");
    expect(html).not.toContain("<b>R&D</b>");
    expect(html).not.toContain("<i>");
  });

  it("cleans the update body like the other update screens", async () => {
    mockFindUnique.mockResolvedValue({
      id: "update-1",
      title: "Q3 update",
      period: "2026-09",
      body: '<p onclick="x()">Hello</p><script>x()</script><img src="/api/documents/doc1/view" alt="Chart"><a href="https://example.com">link</a>',
      company: { name: "Acme", website: null },
      metricValues: [],
      documents: [],
    });
    const html = (await generateUpdateHTML("update-1"))!;
    expect(html).not.toContain("<script>x()");
    expect(html).not.toContain("onclick");
    expect(html).toContain("<p>Hello</p>");
    expect(html).toContain('<img src="/api/documents/doc1/view" alt="Chart">');
    expect(html).toContain('<a href="https://example.com" target="_blank" rel="noopener noreferrer">link</a>');
    // the page's own style block stays
    expect(html).toContain("<style>");
  });

  it("links the company website only when it is an http(s) address", async () => {
    const base = { id: "update-1", title: "T", period: "2026-09", body: "", metricValues: [], documents: [] };
    mockFindUnique.mockResolvedValue({ ...base, company: { name: "Acme", website: "ftp://example.com" } });
    expect((await generateUpdateHTML("update-1"))!).not.toContain("ftp://example.com");
    mockFindUnique.mockResolvedValue({ ...base, company: { name: "Acme", website: "https://example.com" } });
    expect((await generateUpdateHTML("update-1"))!).toContain('<a href="https://example.com"');
  });

  it("brand values match the :root design tokens in globals.css", () => {
    const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
    // First occurrence of each token is the :root (default) block.
    const token = (name: string) => css.match(new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})`))?.[1];
    expect(PDF_COLORS.obsidian).toBe(token("color-text-primary"));
    expect(PDF_COLORS.tide).toBe(token("color-text-secondary"));
    expect(PDF_COLORS.bone).toBe(token("color-border"));
    expect(PDF_COLORS.paper).toBe(token("color-bg"));
    expect(PDF_COLORS.accent).toBe(token("color-accent"));
  });
});
