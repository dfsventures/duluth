// B-412 — what the rich editor's "Add link" button does with the text typed
// into its prompt. Pure so it can be unit tested; RichEditor calls it.
//
// Before this, the raw prompt text went straight to TipTap's setLink, so
// "example.com" became a relative href that the broadcast email/share-page
// sanitiser (src/lib/broadcast-html.ts, which keeps only http(s)/mailto)
// then dropped — the link silently vanished. Now a schemeless address gets
// "https://", and anything that still isn't a usable address is rejected
// with a message instead.
//
// Allowed schemes are a strict subset of TipTap Link's own default allowlist
// (isAllowedUri in @tiptap/extension-link: http, https, ftp, ftps, mailto,
// tel, ...), and every href returned here carries one of them explicitly, so
// TipTap never rejects what this lets through.

export const LINK_ERROR_MESSAGE = "That doesn't look like a web address.";

const ALLOWED_SCHEMES = new Set(["http", "https", "mailto", "tel"]);

export type LinkInput =
  | { kind: "cancel" } // prompt dismissed — do nothing
  | { kind: "unlink" } // empty input — remove the link
  | { kind: "set"; href: string }
  | { kind: "invalid" };

export function normaliseLinkInput(raw: string | null): LinkInput {
  if (raw === null) return { kind: "cancel" };
  const text = raw.trim();
  if (text === "") return { kind: "unlink" };
  if (/\s/.test(text)) return { kind: "invalid" };

  let candidate: string;
  const scheme = /^([a-z][a-z0-9+.-]*):(.*)$/i.exec(text);
  if (scheme && ALLOWED_SCHEMES.has(scheme[1].toLowerCase())) {
    candidate = text;
  } else if (scheme && !/^\d+(?:[/?#]|$)/.test(scheme[2])) {
    // Some other scheme (javascript:, data:, ftp:, ...). "host:8080" is a
    // port, not a scheme, so that case falls through to the https prefix.
    return { kind: "invalid" };
  } else if (text.startsWith("//")) {
    candidate = `https:${text}`;
  } else {
    candidate = `https://${text}`;
  }

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return { kind: "invalid" };
  }
  const protocol = url.protocol.slice(0, -1).toLowerCase();
  if (!ALLOWED_SCHEMES.has(protocol)) return { kind: "invalid" };

  if (protocol === "http" || protocol === "https") {
    // Needs a real-looking host: a dotted name (example.com) or an IPv6
    // literal. Rejects "https://", "https://hello", "https://.com".
    const host = url.hostname;
    if (!host || !(host.startsWith("[") || /^[^.]+(?:\.[^.]+)+$/.test(host))) {
      return { kind: "invalid" };
    }
  } else if (protocol === "mailto") {
    if (!url.pathname) return { kind: "invalid" };
  } else if (!/\d/.test(url.pathname)) {
    // tel: needs at least one digit
    return { kind: "invalid" };
  }

  return { kind: "set", href: candidate };
}
