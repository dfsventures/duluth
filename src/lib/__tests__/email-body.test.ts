import { describe, it, expect } from "vitest";
import { inlineEmailBody } from "@/lib/email-body";

// B-429 (docs/design/email-v1.md section 9.1): the body-tag rewriter for editor HTML.

describe("inlineEmailBody", () => {
  it("styles a paragraph and drops editor classes", () => {
    expect(inlineEmailBody('<p class="prose max-w-full">Hi</p>')).toBe('<p style="margin:0 0 16px;">Hi</p>');
  });

  it("nested lists: <p> inside <li> loses its margin, nested <li> keeps 8px", () => {
    const out = inlineEmailBody("<ul><li><p>One</p><ul><li><p>Sub</p></li></ul></li><li><p>Two</p></li></ul><p>After</p>");
    expect(out).toBe(
      '<ul style="margin:0 0 16px;padding:0 0 0 20px;"><li style="margin:0 0 8px;"><p style="margin:0;">One</p>' +
        '<ul style="margin:0 0 16px;padding:0 0 0 20px;"><li style="margin:0 0 8px;"><p style="margin:0;">Sub</p></li></ul></li>' +
        '<li style="margin:0 0 8px;"><p style="margin:0;">Two</p></li></ul><p style="margin:0 0 16px;">After</p>'
    );
  });

  it("a blockquote with two paragraphs: soft block, 12px between paragraphs, no left bar", () => {
    const out = inlineEmailBody("<blockquote><p>One</p><p>Two</p></blockquote><p>Out</p>");
    expect(out).toContain('<blockquote class="bg-soft" style="margin:0 0 16px;padding:16px 16px 4px;background-color:#F4F5F7;border-radius:6px;">');
    expect(out.match(/<p style="margin:0 0 12px;">/g)).toHaveLength(2);
    expect(out).toContain('</blockquote><p style="margin:0 0 16px;">Out</p>');
    expect(out).not.toContain("border-left");
  });

  it("keeps the author's alignment and indent, appended last so it wins", () => {
    expect(inlineEmailBody('<p style="text-align: center">C</p>')).toBe('<p style="margin:0 0 16px;text-align: center;">C</p>');
    expect(inlineEmailBody('<p style="margin-left: 2em;">I</p>')).toBe('<p style="margin:0 0 16px;margin-left: 2em;">I</p>');
  });

  it("an image fits the column and keeps its src and alt", () => {
    const out = inlineEmailBody('<img src="https://cdn.example.com/a.png" alt="Chart" class="rounded">');
    expect(out).toBe(
      '<img src="https://cdn.example.com/a.png" alt="Chart" style="display:block;max-width:100%;height:auto;border:0;border-radius:6px;margin:16px 0;">'
    );
  });

  it("B-444: an alt that is a file name, empty or missing becomes alt=\"\" (decorative)", () => {
    for (const alt of ["IMG_4032.png", "photo.JPEG", "screenshot 2026.webp", "DSC0012", "DSC_0012 copy", "", "   "]) {
      expect(inlineEmailBody(`<img src="https://cdn.example.com/a.png" alt="${alt}">`), alt).toContain(' alt="" style=');
    }
    expect(inlineEmailBody('<img src="https://cdn.example.com/a.png">')).toContain('<img src="https://cdn.example.com/a.png" alt="" style=');
    expect(inlineEmailBody("<img src='https://cdn.example.com/a.png' alt='IMG_1.heic' />")).toContain(" alt=\"\" style=");
  });

  it("B-444: a real description is kept, quotes escaped", () => {
    expect(inlineEmailBody('<img src="x.png" alt="Revenue chart, Q3">')).toContain('alt="Revenue chart, Q3"');
    expect(inlineEmailBody(`<img src="x.png" alt='The "before" photo'>`)).toContain('alt="The &quot;before&quot; photo"');
  });

  it("a link with & in its URL keeps the URL and gets the accent colour, underline and wrapping", () => {
    const out = inlineEmailBody('<a target="_blank" rel="noopener" href="https://example.com/?a=1&amp;b=2" class="text-primary">x</a>');
    expect(out).toBe(
      '<a target="_blank" rel="noopener" href="https://example.com/?a=1&amp;b=2" class="c-link" style="color:#44688E;text-decoration:underline;word-break:break-word;overflow-wrap:anywhere;">x</a>'
    );
  });

  it("a code block wraps; code inside pre has no second background", () => {
    const out = inlineEmailBody("<pre><code>const a = 1;</code></pre><p>x <code>y</code></p>");
    expect(out).toContain('<pre class="bg-soft" style="margin:0 0 16px;padding:12px 16px;');
    expect(out).toContain("white-space:pre-wrap");
    expect(out).toMatch(/<pre[^>]*><code style="font-family:[^"]*;font-size:inherit;padding:0;">/);
    expect(out).toMatch(/x <code class="bg-soft" style="[^"]*background-color:#F4F5F7/);
  });

  it("headings and rules get colour classes for dark mode", () => {
    const out = inlineEmailBody("<h2>A</h2><h3>B</h3><hr>");
    expect(out).toContain('<h2 class="c-ink" style="margin:32px 0 8px;');
    expect(out).toContain('<h3 class="c-ink" style="margin:24px 0 8px;');
    expect(out).toContain('<hr class="b-line" style="border:0;border-top:1px solid #E3E6EA;');
  });

  it("leaves strong, em, u, s, br and unknown tags alone", () => {
    const html = "<p><strong>b</strong> <em>i</em> <u>u</u> <s>s</s><br>x <span data-x='1'>y</span></p>";
    expect(inlineEmailBody(html)).toBe(
      "<p style=\"margin:0 0 16px;\"><strong>b</strong> <em>i</em> <u>u</u> <s>s</s><br>x <span data-x='1'>y</span></p>"
    );
  });

  it("a single-quoted author style cannot break out of the style attribute", () => {
    const out = inlineEmailBody(`<p style='text-align:center" onclick="x()'>z</p>`);
    expect(out).not.toContain('onclick="x()"');
    expect(out).toContain("&quot; onclick=&quot;x()");
  });

  it("does not touch escaped markup (digest sanitiser output stays text)", () => {
    expect(inlineEmailBody("<p>&lt;p onclick=x&gt;</p>")).toBe('<p style="margin:0 0 16px;">&lt;p onclick=x&gt;</p>');
  });
});
