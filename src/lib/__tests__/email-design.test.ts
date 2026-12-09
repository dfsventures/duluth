import { describe, it, expect, vi, beforeAll } from "vitest";

// B-429 (docs/design/email-v1.md): rules every email must follow, checked on the
// real HTML of every email type. Mocks only the Resend SDK.

const mockSend = vi.fn();
const mockBatchSend = vi.fn();
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: (...args: unknown[]) => mockSend(...args) };
    batch = { send: (...args: unknown[]) => mockBatchSend(...args) };
  },
}));

import * as email from "@/lib/email";
import { preheaderOf } from "@/lib/email";
import { EMAIL_DARK_CLASSES } from "@/lib/email-theme";
import { EMAIL_SAMPLES } from "./fixtures/email-samples";

const rendered = new Map<string, string>();

beforeAll(async () => {
  process.env.BROADCAST_COPY_EMAIL = "copy@example.com";
  for (const s of EMAIL_SAMPLES) {
    mockSend.mockReset();
    mockBatchSend.mockReset();
    mockSend.mockResolvedValue({ data: { id: "e1" }, error: null });
    mockBatchSend.mockResolvedValue({ data: { data: [{ id: "e1" }], errors: [] }, error: null });
    await s.send(email);
    const html = s.batch
      ? (mockBatchSend.mock.calls[0][0] as { html: string }[])[0].html
      : (mockSend.mock.calls[0][0] as { html: string }).html;
    rendered.set(s.name, html);
  }
  delete process.env.BROADCAST_COPY_EMAIL;
});

const TWINS = new Set(Object.keys(EMAIL_DARK_CLASSES));

/** Every opening tag with a style attribute: [tag, classes, style]. */
function styledTags(html: string): { tag: string; classes: string[]; style: string }[] {
  const out: { tag: string; classes: string[]; style: string }[] = [];
  for (const m of html.matchAll(/<([a-z][a-z0-9]*)\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi)) {
    const attrs = m[2];
    const style = /\sstyle="([^"]*)"/i.exec(attrs)?.[1];
    if (!style) continue;
    const classes = (/\sclass="([^"]*)"/i.exec(attrs)?.[1] ?? "").split(/\s+/).filter(Boolean);
    out.push({ tag: m[0].slice(0, 140), classes, style });
  }
  return out;
}

describe("B-429 email design rules", () => {
  it("renders every email type", () => {
    expect(rendered.size).toBe(EMAIL_SAMPLES.length);
  });

  it("every inline colour or background has a dark-mode class twin", () => {
    const missing: string[] = [];
    for (const [name, html] of rendered) {
      for (const t of styledTags(html)) {
        const twins = t.classes.filter((c) => TWINS.has(c));
        const hasColor = /(?:^|;)\s*color\s*:/i.test(t.style);
        const hasBg = /(?:^|;)\s*background(?:-color)?\s*:\s*#/i.test(t.style);
        const hasBorder = /(?:^|;)\s*border(?:-top|-bottom|-left|-right)?\s*:[^;]*#/i.test(t.style);
        if (hasColor && !twins.some((c) => c.startsWith("c-") || c === "btn-a")) missing.push(`${name}: colour ${t.tag}`);
        if (hasBg && !twins.some((c) => c.startsWith("bg-"))) missing.push(`${name}: background ${t.tag}`);
        if (hasBorder && !twins.some((c) => c.startsWith("b-"))) missing.push(`${name}: border ${t.tag}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("the dark block is present and covers every twin class", () => {
    const html = rendered.get("approval")!;
    const dark = html.slice(html.indexOf("@media (prefers-color-scheme:dark)"));
    for (const cls of TWINS) expect(dark).toContain(`.${cls}{`);
    expect(html).toContain('<meta name="color-scheme" content="light dark" />');
  });

  it("uses nothing mail apps drop or mangle: flex, gap, rgba, CSS variables, calc, web fonts", () => {
    for (const [name, html] of rendered) {
      expect(html, name).not.toMatch(/display:\s*flex|[;"\s]gap:|rgba\(|var\(--|calc\(/);
      expect(html, name).not.toContain("fonts.googleapis.com");
      expect(html, name).not.toContain("@import");
    }
  });

  it("no button sits inside a <p> (a table inside a <p> is invalid)", () => {
    for (const [name, html] of rendered) expect(html, name).not.toMatch(/<p\b[^>]*>\s*<table/);
  });

  it("the column is fluid: no fixed 600 width outside the Outlook conditional", () => {
    for (const [name, html] of rendered) {
      const outsideMso = html.replace(/<!--\[if mso\]>[\s\S]*?<!\[endif\]-->/g, "");
      expect(outsideMso, name).not.toMatch(/width="600"/);
      expect(html, name).toContain("max-width:600px");
    }
  });

  it("the wordmark pair: light by default, dark swapped in by the media query", () => {
    const html = rendered.get("approval")!;
    expect(html).toContain('/brand/molly-email-wordmark-light.png" alt="Molly" width="88" height="28" class="only-light"');
    expect(html).toContain('/brand/molly-email-wordmark-dark.png" alt="Molly" width="88" height="28" class="only-dark"');
  });

  it("the eyebrow is the same neutral grey in every email, including the rejection", () => {
    expect(rendered.get("rejection")).toContain('<p class="c-muted" style="margin:0 0 4px;font-size:13px;line-height:18px;font-weight:600;color:#5A616C;">Access Request</p>');
    expect(rendered.get("rejection")).not.toContain("#A65A3E");
  });

  it("the digest to-do list is a table", () => {
    const html = rendered.get("weekly-digest")!;
    expect(html).not.toContain("list-style: none");
    expect(html).toMatch(/<td width="32" valign="top"/);
    expect(html).toContain('<span style="text-decoration:line-through;">Review the draft quarterly letter</span>');
  });

  it("the team copy has one frame, not a whole email nested inside another", () => {
    const html = rendered.get("broadcast-team-copy")!;
    expect(html.match(/<!DOCTYPE html>/g)).toHaveLength(1);
    expect(html.match(/<body\b/g)).toHaveLength(1);
  });

  it("broadcasts get no automatic button (decision 6)", () => {
    expect(rendered.get("broadcast")).not.toContain('class="btn-table"');
    expect(rendered.get("approval")).toContain('class="btn-table"');
  });

  it("sendTestEmail shows the From address escaped, so the address is visible", () => {
    expect(rendered.get("test-email")).toContain("&lt;hello@dfs.vc&gt;");
  });

  it("the longest realistic broadcast stays under Gmail's ~102KB clip", () => {
    const html = rendered.get("broadcast-long")!;
    const bytes = Buffer.byteLength(html, "utf8");
    expect(bytes).toBeLessThan(102 * 1024);
  });

  it("every email has a hidden preheader taken from its own words", () => {
    for (const [name, html] of rendered) {
      const pre = /<div style="display:none;[^"]*">([\s\S]*?)&#847;/.exec(html)?.[1] ?? "";
      expect(pre.length, name).toBeGreaterThan(0);
    }
  });
});

describe("preheaderOf", () => {
  it("skips the eyebrow and a greeting, takes the first real paragraph", () => {
    const content = `<p>Eyebrow</p><h1>Title</h1><p>Hi Jo,</p><p>It's been <strong>45 days</strong> since your last update, and we'd love to hear how things are going.</p>`;
    expect(preheaderOf(content)).toBe("It's been 45 days since your last update, and we'd love to hear how things are going.");
  });

  it("cuts at about 100 characters on a word boundary", () => {
    const long = "word ".repeat(40).trim();
    const out = preheaderOf(`<p>E</p><p>${long}</p>`);
    expect(out.length).toBeLessThanOrEqual(101);
    expect(out.endsWith("word…")).toBe(true);
  });

  it("falls back to the heading", () => {
    expect(preheaderOf("<p>E</p><h1>Your access code</h1><p>short</p>")).toBe("Your access code");
  });

  it("decodes entities to plain text (the wrapper escapes it once)", () => {
    expect(preheaderOf("<p>E</p><p>Good news &mdash; you're in. Q1 &amp; Q2 &lt;SPV&gt; is ready for you.</p>")).toBe(
      "Good news — you're in. Q1 & Q2 <SPV> is ready for you."
    );
  });
});
