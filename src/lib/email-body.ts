// B-429 (docs/design/email-v1.md sections 5 and 9). Editor HTML (TipTap) reaches
// email with classes that do nothing there, so every tag gets inline styles.
// They must be inline, not in the <style> block: Gmail's forward drops <style>.
// Each coloured tag also gets a class twin so the dark-mode block can override it.
//
// Not a sanitiser: it restyles whatever it is given. Callers that need safety
// sanitise first (the digest runs sanitizeDigestHtml before this). The broadcast
// body stays unsanitised in the email path, as before (decision 8, H-1491).

import { EMAIL_LIGHT as C, EMAIL_FONT_MONO as MONO } from "@/lib/email-theme";

/** Same tokeniser as broadcast-html.ts: quoted attribute values may hold ">". */
const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;

interface TagStyle {
  style: string;
  cls?: string;
}

const STY: Record<string, TagStyle> = {
  p: { style: "margin:0 0 16px;" },
  h2: { style: `margin:32px 0 8px;font-size:18px;line-height:26px;font-weight:600;color:${C.ink};`, cls: "c-ink" },
  h3: { style: `margin:24px 0 8px;font-size:16px;line-height:24px;font-weight:600;color:${C.ink};`, cls: "c-ink" },
  ul: { style: "margin:0 0 16px;padding:0 0 0 20px;" },
  ol: { style: "margin:0 0 16px;padding:0 0 0 24px;" },
  li: { style: "margin:0 0 8px;" },
  blockquote: { style: `margin:0 0 16px;padding:16px 16px 4px;background-color:${C.soft};border-radius:6px;`, cls: "bg-soft" },
  pre: {
    style: `margin:0 0 16px;padding:12px 16px;background-color:${C.soft};border-radius:6px;font-family:${MONO};font-size:14px;line-height:20px;white-space:pre-wrap;word-break:break-word;`,
    cls: "bg-soft",
  },
  code: { style: `font-family:${MONO};font-size:14px;background-color:${C.soft};padding:1px 4px;border-radius:4px;word-break:break-word;`, cls: "bg-soft" },
  a: { style: `color:${C.accent};text-decoration:underline;word-break:break-word;overflow-wrap:anywhere;`, cls: "c-link" },
  img: { style: "display:block;max-width:100%;height:auto;border:0;border-radius:6px;margin:16px 0;" },
  hr: { style: `border:0;border-top:1px solid ${C.line};height:0;margin:24px 0;`, cls: "b-line" },
};
// The editor only makes h2 and h3; h4 (spec) and h1 (pasted or email-intake HTML)
// borrow the nearest style so they never render at the browser's default size.
STY.h4 = STY.h3;
STY.h1 = STY.h2;

const VOID = new Set(["br", "hr", "img"]);

/** An alt that is really a file name ("IMG_4032.png", "DSC0012"): worse than silence (B-444). */
const FILE_NAME_ALT = /\.(?:png|jpe?g|gif|webp|heic)\s*$|(?:IMG_|DSC_?)\d+/i;

const ALT_ATTR = /\salt\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;

/**
 * Image alt text for email (B-444, docs/design/email-wording-v1.md, image alt
 * text part 2): keeps a real description, and writes alt="" when it is missing,
 * empty or a file name, so screen readers and image-blocked mail apps skip the
 * image instead of reading out "IMG_4032.png". Also fixes images in old drafts.
 */
function imgAlt(attrs: string): string {
  const m = ALT_ATTR.exec(attrs);
  const value = (m ? (m[1] ?? m[2] ?? m[3] ?? "") : "").trim();
  const keep = value && !FILE_NAME_ALT.test(value) ? value : "";
  return `${attrs.replace(ALT_ATTR, "")} alt="${keep.replace(/"/g, "&quot;")}"`;
}

/** Inline-styles editor HTML for email. Drops `class`, keeps the author's `style` (appended last so it wins). */
export function inlineEmailBody(html: string): string {
  const stack: string[] = [];
  return html.replace(TAG, (m, close: string, rawName: string, rest: string) => {
    const name = rawName.toLowerCase();
    const isVoid = VOID.has(name);
    if (close) {
      const i = stack.lastIndexOf(name);
      if (i > -1) stack.length = i;
      return m;
    }
    let entry = STY[name];
    if (!entry) {
      if (!isVoid && !/\/\s*$/.test(rest)) stack.push(name);
      return m;
    }
    if (name === "p" && stack.includes("li")) entry = { style: "margin:0;" }; // TipTap puts a <p> in every <li>
    else if (name === "p" && stack.includes("blockquote")) entry = { style: "margin:0 0 12px;" };
    if (name === "code" && stack.includes("pre")) entry = { style: `font-family:${MONO};font-size:inherit;padding:0;` };

    const existing = (/\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(rest) ?? [])
      .slice(1)
      .find((v) => v !== undefined) ?? "";
    // Drop editor classes and the old style (re-added below), and a self-closing slash.
    let attrs = rest.replace(/\s(?:class|style)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+)/gi, "").replace(/\s*\/\s*$/, "");
    if (name === "img") attrs = imgAlt(attrs);
    if (!isVoid) stack.push(name);
    const author = existing.trim().replace(/"/g, "&quot;");
    const style = entry.style + (author && !author.endsWith(";") ? author + ";" : author);
    return `<${name}${attrs}${entry.cls ? ` class="${entry.cls}"` : ""} style="${style}">`;
  });
}
