// B-429 email look (docs/design/email-v1.md section 4). Light values are the app's own
// tokens (globals.css); dark values are the app's dark tier. Solid hex only: no rgba,
// CSS variables or calc(), which mail apps drop.

export const EMAIL_LIGHT = {
  canvas: "#F4F5F7", // page, footer band
  card: "#FFFFFF", // the column
  soft: "#F4F5F7", // quote, code, note, access code
  line: "#E3E6EA", // hairline
  ink: "#15181D", // headings
  ink2: "#474D57", // body
  muted: "#5A616C", // meta, fine print, footer
  accent: "#44688E", // links, button
  onAccent: "#FFFFFF", // button label
  ctl: "#858C97", // checkbox edge
};

export const EMAIL_DARK = {
  canvas: "#0E1013",
  card: "#14171B",
  soft: "#20242A",
  line: "#2A2F36",
  ink: "#E9ECF0",
  ink2: "#A7AEB9",
  muted: "#9AA1AC",
  accent: "#7BA9DD",
  onAccent: "#0C1522",
  ctl: "#6E7681",
};

/** Inter if installed, then the phone's own font. No web font is loaded (decision 5). */
export const EMAIL_FONT = "Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
export const EMAIL_FONT_MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace";

/**
 * Every class that carries a dark twin. An element with an inline colour or
 * background must carry one of these (email-dark-twins.test.ts checks it).
 */
export const EMAIL_DARK_CLASSES = {
  "bg-canvas": `background-color:${EMAIL_DARK.canvas}!important`,
  "bg-card": `background-color:${EMAIL_DARK.card}!important`,
  "bg-soft": `background-color:${EMAIL_DARK.soft}!important`,
  "bg-line": `background-color:${EMAIL_DARK.line}!important`,
  "bg-btn":`background-color:${EMAIL_DARK.accent}!important`,
  "btn-a": `color:${EMAIL_DARK.onAccent}!important`,
  "c-ink": `color:${EMAIL_DARK.ink}!important`,
  "c-ink2": `color:${EMAIL_DARK.ink2}!important`,
  "c-muted": `color:${EMAIL_DARK.muted}!important`,
  "c-link": `color:${EMAIL_DARK.accent}!important`,
  "b-line": `border-color:${EMAIL_DARK.line}!important`,
  "b-ctl": `border-color:${EMAIL_DARK.ctl}!important`,
  "b-accent": `border-color:${EMAIL_DARK.accent}!important`,
} as const;

export type EmailDarkClass = keyof typeof EMAIL_DARK_CLASSES;

/** The rules inside @media (prefers-color-scheme: dark). */
export function emailDarkRules(): string {
  const rules = Object.entries(EMAIL_DARK_CLASSES).map(([cls, decl]) => `.${cls}{${decl}}`);
  rules.push(
    ".only-light{display:none!important;max-height:0!important;overflow:hidden!important;mso-hide:all!important}",
    ".only-dark{display:block!important;max-height:none!important;overflow:visible!important;mso-hide:none!important}"
  );
  return rules.join("\n");
}
