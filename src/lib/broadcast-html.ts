// Founder-facing read view of admin broadcasts. Broadcast bodies are admin-authored
// TipTap HTML (the email path trusts it); this allowlist sanitizer makes the in-app
// read view safe regardless: unknown tags are dropped (text kept), script-like
// elements are dropped with their content, and attributes are limited to a few
// vetted ones.

const DROP_WITH_CONTENT = /<(script|style|iframe|object|embed|noscript|template)\b[\s\S]*?<\/\1\s*>/gi;
const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;

const ALLOWED = new Set([
  "p", "br", "strong", "b", "em", "i", "u", "s", "strike", "code", "pre", "blockquote",
  "h2", "h3", "h4", "ul", "ol", "li", "hr", "a", "img", "span",
]);
const VOID = new Set(["br", "hr", "img"]);

function attr(raw: string, name: string): string | null {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(raw);
  return m ? (m[1] ?? m[2] ?? m[3] ?? "") : null;
}

/**
 * Escape a plain (already decoded) string for a double-quoted attribute. Every `&` is escaped,
 * so the browser decodes the output back to exactly this string.
 */
export function escAttr(v: string): string {
  return v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// Named references that matter for URLs and attribute text. Any other named reference is left
// as literal text, and because output is always re-escaped it reaches the browser unchanged.
const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  colon: ":", tab: "\t", newline: "\n", sol: "/", bsol: "\\", lpar: "(", rpar: ")",
  period: ".", comma: ",", semi: ";", excl: "!", quest: "?", num: "#", percnt: "%",
  equals: "=", plus: "+", commat: "@", lowbar: "_", hyphen: "-", dash: "-",
};

function codePoint(n: number): string {
  if (!Number.isFinite(n) || n <= 0 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) return "�";
  return String.fromCodePoint(n);
}

/** Decode character references (decimal, hex, and the named ones above) to the real string. */
export function decodeEntities(v: string): string {
  return v.replace(/&(?:#(\d+);?|#x([0-9a-f]+);?|([a-z]+);)/gi, (whole, dec?: string, hex?: string, name?: string) => {
    if (dec !== undefined) return codePoint(parseInt(dec, 10));
    if (hex !== undefined) return codePoint(parseInt(hex, 16));
    // Matched without regard to case (HTML spells some of these Tab, NewLine): decoding a little
    // more than a browser would only makes the scheme check stricter.
    return NAMED[(name ?? "").toLowerCase()] ?? whole;
  });
}

/**
 * Only http(s), mailto and (for images) https; anything else is dropped. The attribute text is
 * decoded and cleaned the way URL parsers clean it (tab and newline removed anywhere, leading and
 * trailing control characters and spaces trimmed), the scheme is checked on that cleaned value, and
 * the cleaned value itself is returned, so what is checked is what gets written out. Callers must
 * pass the result through escAttr. Values that still contain a control character are refused.
 */
export function safeUrl(raw: string, allowMailto: boolean): string | null {
  const v = decodeEntities(raw).replace(/[\t\n\r]/g, "").replace(/^[\u0000- ]+|[\u0000- ]+$/g, "");
  if (/[\u0000-\u001f\u007f]/.test(v)) return null;
  if (/^https?:\/\//i.test(v)) return v;
  if (allowMailto && /^mailto:/i.test(v)) return v;
  return null;
}

function safeStyle(raw: string | null): string {
  if (!raw) return "";
  const out: string[] = [];
  for (const decl of raw.split(";")) {
    const m = /^\s*(text-align|margin-left)\s*:\s*(left|right|center|justify|\d{1,3}(?:\.\d+)?(?:px|em|rem))\s*$/i.exec(decl);
    if (m) out.push(`${m[1].toLowerCase()}: ${m[2].toLowerCase()}`);
  }
  return out.length ? ` style="${out.join("; ")}"` : "";
}

export function sanitizeBroadcastHtml(html: string): string {
  const stripped = html.replace(DROP_WITH_CONTENT, "");
  let out = "";
  let last = 0;
  TAG.lastIndex = 0;
  let m: RegExpExecArray | null;
  const escText = (t: string) => t.replace(/</g, "&lt;");
  while ((m = TAG.exec(stripped))) {
    out += escText(stripped.slice(last, m.index));
    last = m.index + m[0].length;
    const closing = m[1] === "/";
    const name = m[2].toLowerCase();
    const rest = m[3];
    if (!ALLOWED.has(name)) continue;
    if (closing) {
      if (!VOID.has(name)) out += `</${name}>`;
      continue;
    }
    if (name === "a") {
      const href = attr(rest, "href");
      const safe = href !== null ? safeUrl(href, true) : null;
      out += safe ? `<a href="${escAttr(safe)}" target="_blank" rel="noopener noreferrer">` : "<a>";
    } else if (name === "img") {
      const src = attr(rest, "src");
      const safe = src !== null ? safeUrl(src, false) : null;
      if (!safe) continue;
      out += `<img src="${escAttr(safe)}" alt="${escAttr(decodeEntities(attr(rest, "alt") ?? ""))}">`;
    } else if (VOID.has(name)) {
      out += `<${name}>`;
    } else if (name === "p" || name === "h2" || name === "h3" || name === "h4" || name === "span") {
      out += `<${name}${safeStyle(attr(rest, "style"))}>`;
    } else {
      out += `<${name}>`;
    }
  }
  out += escText(stripped.slice(last));
  return out;
}
