// A stored website or profile link is shown as a clickable link only when it is an http(s)
// address. Anything else (older values saved before the save-time check) is not linked.
// No imports: safe for client components.

/** The trimmed value when it starts with http:// or https://, otherwise null. */
export function webLinkHref(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  return /^https?:\/\//i.test(v) ? v : null;
}
