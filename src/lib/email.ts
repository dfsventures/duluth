import { Resend } from "resend";
import { ORG_NAME, ORG_FULL_NAME } from "@/lib/org";
import { sanitizeDigestHtml } from "@/lib/digest-html";
import { sanitizeUpdateHtml } from "@/lib/update-html";
import { SETUP_TOKEN_TTL_DAYS } from "@/lib/setup-token";
import { EMAIL_LIGHT, EMAIL_DARK, EMAIL_FONT, EMAIL_FONT_MONO, emailDarkRules } from "@/lib/email-theme";
import { inlineEmailBody } from "@/lib/email-body";

const resend = new Resend(process.env.RESEND_API_KEY || "re_placeholder");

export const FROM = process.env.EMAIL_FROM || `Molly from ${ORG_NAME} <hello@dfs.vc>`;
// Broadcasts to portfolio-company contacts use their own sender display name
// (BROADCAST_EMAIL_FROM); the fallback is the org name.
const BROADCAST_FROM = process.env.BROADCAST_EMAIL_FROM || `${ORG_NAME} <hello@dfs.vc>`;
// Team inbox (new-application, update-published and diligence-complete
// notifications; reply-to on broadcasts and LP report emails). Set TEAM_EMAIL
// in every real deploy: the fallback is a synthetic placeholder (F113) so no
// real address lives in the source.
const TEAM_EMAIL = process.env.TEAM_EMAIL || "team@example.com";
export const BASE_URL = process.env.NEXTAUTH_URL || "http://localhost:3000";
const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL || "support@dfs.vc";
// Molly only, no DFS logo (2026-10-19). Transparent 2x PNG pair (B-429): dark letters
// for light mode, light letters for dark mode. The old opaque molly-email-wordmark.png
// stays in public/brand for emails already sent.
const EMAIL_LOGO_PATH = process.env.EMAIL_LOGO_PATH || "/brand/molly-email-wordmark-light.png";
const EMAIL_LOGO_DARK_PATH = process.env.EMAIL_LOGO_DARK_PATH || "/brand/molly-email-wordmark-dark.png";

// ---------------------------------------------------------------------------
// Look (B-429, docs/design/email-v1.md): tokens live in email-theme.ts
// ---------------------------------------------------------------------------

const C = EMAIL_LIGHT;
const FONT = EMAIL_FONT;
const FONT_MONO = EMAIL_FONT_MONO;

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

/** Throws if Resend returned an error, so callers surface the real reason. */
function assertSent(result: { data: unknown; error: unknown }, context: string) {
  if (result.error) {
    console.error(`Resend error [${context}]:`, result.error);
    throw new Error(`Email delivery failed (${context}): ${JSON.stringify(result.error)}`);
  }
}

/** Escapes plain-text values before interpolation into email HTML. Mirrors src/lib/pdf.ts. */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** One quiet grey line above the title, the same in every email (decision 3). */
function eyebrow(label: string): string {
  return `<p class="c-muted" style="margin:0 0 4px;font-size:13px;line-height:18px;font-weight:600;color:${C.muted};">${label}</p>`;
}

// --- Preheader (decision 7): the first real paragraph, no new copy -----------

function textOf(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&mdash;/g, "—")
    .replace(/&middot;/g, "·")
    .replace(/&rsquo;/g, "’")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The grey line beside the subject in the inbox: the first paragraph after the
 * eyebrow that is 30+ characters and not a greeting, cut at about 100 characters
 * on a word boundary; the heading if there is none. Plain text, unescaped.
 */
export function preheaderOf(content: string): string {
  const ps = Array.from(content.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi), (m) => textOf(m[1])).slice(1);
  const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(content);
  return cutPreheader(ps.find((p) => p.length >= 30 && !/^Hi\b.*,$|^Hello,$/.test(p)) ?? (h1 ? textOf(h1[1]) : ""));
}

/** Cuts a preheader at about 100 characters on a word boundary. Plain text in, plain text out. */
function cutPreheader(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > 100 ? t.slice(0, 100).replace(/\s+\S*$/, "") + "…" : t;
}

// Spacer after the preheader so mail apps do not pull the email's first words in after it.
const PREHEADER_PAD = "&#847;&zwnj;&nbsp;".repeat(45);

const WRAPPER_STYLE = `
html{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}
body{margin:0;padding:0;width:100%!important}
table{border-collapse:collapse;mso-table-lspace:0;mso-table-rspace:0}
img{border:0;outline:none;text-decoration:none;-ms-interpolation-mode:bicubic;max-width:100%;height:auto}
a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important}
u+#body a{color:inherit}
.only-dark{display:none;max-height:0;overflow:hidden;mso-hide:all}
@media (min-width:601px){
.outer{padding:32px 16px!important}
.px{padding-left:32px!important;padding-right:32px!important}
.card{border:1px solid ${C.line}!important;border-radius:8px!important}
}
@media (max-width:600px){
.btn-table{width:100%!important}
.btn-a{display:block!important}
}
@media (prefers-color-scheme:dark){
${emailDarkRules()}
.card{border-color:${EMAIL_DARK.line}!important}
}`;

/**
 * The frame every email shares (docs/design/email-v1.md section 4). Phone layout is
 * the inline default; the <style> block only enhances (wide padding, full-width
 * button, dark mode), because Gmail's forward and IMAP accounts drop it. Colours
 * sit on their own cells, never on <body>, which mail apps drop when forwarding.
 */
interface EmailFrameOptions {
  /** Team notices (B-444): the footer's second line says it came from Molly, not "reply to a person". */
  internal?: boolean;
  /** Plain-text inbox preview line; wins over the one derived from the first paragraph (B-444). */
  preheader?: string;
  /** Plain-text postal address, one line under the org line (broadcasts only, B-444). */
  postalAddress?: string;
}

function emailWrapper(content: string, opts: EmailFrameOptions = {}): string {
  const pre = opts.preheader?.trim() ? cutPreheader(opts.preheader) : preheaderOf(content);
  const address = opts.postalAddress?.trim() ? `${escapeHtml(opts.postalAddress.trim())}<br>\n` : "";
  const secondLine = opts.internal ? "Team notice from Molly." : "Questions? Reply to this email. It reaches a person.";
  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="x-apple-disable-message-reformatting" />
<meta name="color-scheme" content="light dark" />
<meta name="supported-color-schemes" content="light dark" />
<style>
:root{color-scheme:light dark;supported-color-schemes:light dark}${WRAPPER_STYLE}
</style>
</head>
<body id="body" style="margin:0;padding:0;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;opacity:0;">${escapeHtml(pre)}${PREHEADER_PAD}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="bg-canvas" bgcolor="${C.canvas}" style="width:100%;background-color:${C.canvas};"><tr><td align="center" class="outer" style="padding:0;">
<!--[if mso]><table role="presentation" align="center" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="card bg-card" bgcolor="${C.card}" style="width:100%;max-width:600px;background-color:${C.card};border-collapse:separate;">
<tr><td class="px" style="padding:24px 16px 0;text-align:left;">
<img src="${BASE_URL}${EMAIL_LOGO_PATH}" alt="Molly" width="88" height="28" class="only-light" style="display:block;width:88px;height:28px;border:0;" />
<!--[if !mso]><!--><img src="${BASE_URL}${EMAIL_LOGO_DARK_PATH}" alt="Molly" width="88" height="28" class="only-dark" style="display:none;width:88px;height:28px;border:0;max-height:0;overflow:hidden;mso-hide:all;" /><!--<![endif]-->
</td></tr>
<tr><td class="px c-ink2" style="padding:24px 16px 32px;text-align:left;font-family:${FONT};font-size:16px;line-height:24px;color:${C.ink2};">
${content}
</td></tr>
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;"><tr><td class="px c-muted" style="padding:24px 16px 40px;text-align:left;font-family:${FONT};font-size:13px;line-height:20px;color:${C.muted};">
${ORG_FULL_NAME} | Molly, our portfolio platform<br>
${address}${secondLine}
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body>
</html>`;
}

/**
 * A table button: the whole 48px block is the link. Full width on a phone (media
 * query), shrink-to-fit wide; mso-padding-alt keeps its size in Outlook for Windows.
 * The href is escaped here, once; callers pass it raw.
 */
function primaryButton(href: string, label: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" class="btn-table" style="border-collapse:separate;"><tr><td class="bg-btn" bgcolor="${C.accent}" style="background-color:${C.accent};border-radius:6px;mso-padding-alt:14px 24px;"><a href="${escapeHtml(href)}" class="btn-a" style="display:inline-block;padding:14px 24px;font-family:${FONT};font-size:16px;line-height:20px;font-weight:600;color:${C.onAccent};text-decoration:none;text-align:center;border-radius:6px;">${label}</a></td></tr></table>`;
}

function heading(text: string): string {
  return `<h1 class="c-ink" style="margin:0 0 12px;font-family:${FONT};font-size:24px;line-height:30px;font-weight:600;letter-spacing:-0.01em;color:${C.ink};">${text}</h1>`;
}

function subheading(text: string): string {
  return `<h2 class="c-ink" style="margin:32px 0 8px;font-family:${FONT};font-size:18px;line-height:26px;font-weight:600;color:${C.ink};">${text}</h2>`;
}

function hairline(): string {
  return `<div class="bg-line" style="height:1px;line-height:1px;font-size:1px;background-color:${C.line};margin:24px 0;">&nbsp;</div>`;
}

/** Fine print: 13/20 muted. `margin` is the CSS margin shorthand. */
function finePrint(html: string, margin = "24px 0 0"): string {
  return `<p class="c-muted" style="margin:${margin};font-size:13px;line-height:20px;color:${C.muted};">${html}</p>`;
}

/** A link inside running text: accent, underlined. */
function textLink(href: string, text: string): string {
  return `<a href="${href}" class="c-link" style="color:${C.accent};text-decoration:underline;">${text}</a>`;
}

/** A soft grey block (quote, team-copy note). */
function softBlock(inner: string, padding: string, margin = "0 0 24px"): string {
  return `<div class="bg-soft" style="background-color:${C.soft};border-radius:6px;padding:${padding};margin:${margin};">${inner}</div>`;
}

/** Field rows: no boxes, label over value, a hairline between rows. Values are escaped here. */
function fieldRows(rows: [label: string, value: string][]): string {
  const cells = rows
    .map(
      ([label, value], i) =>
        `<tr><td class="b-line" style="padding:12px 0;border-top:1px solid ${C.line};${i === rows.length - 1 ? `border-bottom:1px solid ${C.line};` : ""}"><p class="c-muted" style="margin:0 0 2px;font-size:13px;line-height:18px;color:${C.muted};">${label}</p><p class="c-ink" style="margin:0;font-size:16px;line-height:24px;font-weight:600;color:${C.ink};word-break:break-word;">${escapeHtml(value)}</p></td></tr>`
    )
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;border-collapse:collapse;">${cells}</table>`;
}

function linkFallback(link: string): string {
  return finePrint(
    `Having trouble? Copy and paste this URL into your browser:<br><span class="c-link" style="color:${C.accent};word-break:break-all;">${link}</span>`
  );
}

// ---------------------------------------------------------------------------
// Emails
// ---------------------------------------------------------------------------

export async function sendApprovalEmail(email: string, token: string) {
  const link = `${BASE_URL}/set-password?token=${token}`;

  const result = await resend.emails.send({
    from: FROM,
    replyTo: SUPPORT_EMAIL,
    to: email,
    subject: "You're approved — set up your Molly account",
    html: emailWrapper(`
      ${eyebrow("Access approved")}
      ${heading("Welcome aboard")}
      <p style="margin: 0 0 16px;">Good news &mdash; you're in. We're glad to have you on Molly.</p>
      <p style="margin: 0 0 24px;">Set a password and you're ready to go: share updates, track your metrics, and keep your investors in the loop from one place.</p>

      ${primaryButton(link, "Set your password →")}

      ${finePrint(`This link expires in <strong>${SETUP_TOKEN_TTL_DAYS} days</strong>. If you didn't apply for a Molly account, you can safely ignore this email.`)}
      ${linkFallback(link)}
    `),
  });
  assertSent(result, "approval");
}

export async function sendRejectionEmail(email: string) {
  const result = await resend.emails.send({
    from: FROM,
    replyTo: SUPPORT_EMAIL,
    to: email,
    subject: "Update on your Molly access request",
    html: emailWrapper(`
      ${eyebrow("Access request")}
      ${heading("Thanks for your interest")}
      <p style="margin: 0 0 16px;">Thank you for applying for access to Molly. We took a careful look, and we're not able to approve your request right now.</p>
      <p style="margin: 0 0 24px;">If you think this was a mistake or have questions, reach out to us directly at ${textLink(`mailto:${SUPPORT_EMAIL}`, SUPPORT_EMAIL)} and we'll be happy to help.</p>
      <p style="margin: 0;">The ${ORG_NAME} team</p>
    `),
  });
  assertSent(result, "rejection");
}

export async function sendUpdatePublishedEmail(opts: {
  companyName: string;
  companyId: string;
  updateId: string;
  title: string;
  period: string;
  body: string;
  metrics?: { name: string; unit: string | null; value: number }[];
}) {
  const adminLink = `${BASE_URL}/admin/companies/${opts.companyId}`;

  const metricsSection =
    opts.metrics && opts.metrics.length > 0
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0;border-collapse:collapse;">
          <tr>
            <th align="left" class="c-muted b-line" style="padding:0 16px 8px 0;border-bottom:1px solid ${C.line};font-size:13px;line-height:18px;font-weight:600;text-align:left;color:${C.muted};">Metric</th>
            <th align="right" class="c-muted b-line" style="padding:0 0 8px;border-bottom:1px solid ${C.line};font-size:13px;line-height:18px;font-weight:600;text-align:right;color:${C.muted};">Value</th>
          </tr>
          ${opts.metrics
            .map(
              (m) => `<tr>
            <td class="b-line" style="padding:12px 16px 12px 0;border-bottom:1px solid ${C.line};font-size:16px;line-height:24px;">${escapeHtml(m.name)}</td>
            <td class="b-line c-ink" style="padding:12px 0;border-bottom:1px solid ${C.line};font-size:16px;line-height:24px;font-weight:600;text-align:right;white-space:nowrap;color:${C.ink};font-variant-numeric:tabular-nums;">${Number(m.value).toLocaleString()}${m.unit ? `<span class="c-muted" style="font-weight:400;font-size:13px;color:${C.muted};"> ${escapeHtml(m.unit)}</span>` : ""}</td>
          </tr>`
            )
            .join("")}
        </table>`
      : "";

  const result = await resend.emails.send({
    from: FROM,
    replyTo: SUPPORT_EMAIL,
    to: TEAM_EMAIL,
    subject: `[${opts.companyName}] ${opts.title} — ${opts.period}`,
    html: emailWrapper(`
      ${eyebrow("Portfolio update")}
      ${heading(escapeHtml(opts.companyName))}
      <p class="c-muted" style="margin:0 0 20px;font-size:14px;line-height:20px;color:${C.muted};">${escapeHtml(opts.title)} &middot; ${escapeHtml(opts.period)}</p>

      ${metricsSection}

      <div>
        ${inlineEmailBody(sanitizeUpdateHtml(opts.body))}
      </div>

      <div style="margin-top: 32px;">
        ${primaryButton(adminLink, "Open company page →")}
      </div>
    `, { internal: true }),
  });
  assertSent(result, "update-published");
}

export async function sendNewSignupNotification(founderEmail: string, founderName: string | null) {
  const approvalsLink = `${BASE_URL}/admin/approvals`;

  const result = await resend.emails.send({
    from: FROM,
    replyTo: SUPPORT_EMAIL,
    to: TEAM_EMAIL,
    subject: `New access request: ${founderName || founderEmail}`,
    html: emailWrapper(`
      ${eyebrow("New application")}
      ${heading("Someone applied for access")}

      ${fieldRows([
        ["Name", founderName || "—"],
        ["Email", founderEmail],
      ])}

      ${primaryButton(approvalsLink, "Review application →")}
    `, { internal: true }),
  });
  assertSent(result, "new-signup");
}

export async function sendUpdateReminderEmail(opts: {
  toEmail: string;
  founderName: string | null;
  companyName: string;
  daysSinceLastUpdate: number;
}) {
  const dashboardLink = `${BASE_URL}/dashboard`;

  const result = await resend.emails.send({
    from: FROM,
    replyTo: SUPPORT_EMAIL,
    to: opts.toEmail,
    subject: `Time for a ${opts.companyName} update`,
    html: emailWrapper(`
      ${eyebrow("Reminder")}
      ${heading("Time for an update")}
      <p style="margin: 0 0 16px;">Hi${opts.founderName ? ` ${escapeHtml(opts.founderName.split(" ")[0])}` : ""},</p>
      <p style="margin: 0 0 24px;">It's been <strong>${opts.daysSinceLastUpdate} day${opts.daysSinceLastUpdate === 1 ? "" : "s"}</strong> since your last <strong>${escapeHtml(opts.companyName)}</strong> update, and we'd love to hear how things are going. A few honest lines &mdash; wins, blockers, numbers &mdash; is plenty.</p>

      ${primaryButton(dashboardLink, "Submit an update →")}

      ${finePrint(`You're receiving this because ${ORG_NAME} has configured update reminders for ${escapeHtml(opts.companyName)}.`)}
    `),
  });
  assertSent(result, "update-reminder");
}

export async function sendTeamInviteEmail(opts: {
  toEmail: string;
  inviterName: string | null;
  companyName: string;
  token: string;
}) {
  const link = `${BASE_URL}/set-password?token=${opts.token}`;

  const result = await resend.emails.send({
    from: FROM,
    replyTo: SUPPORT_EMAIL,
    to: opts.toEmail,
    subject: `${opts.companyName} invited you to join Molly`,
    html: emailWrapper(`
      ${eyebrow("Team invite")}
      ${heading("Come join your team")}
      <p style="margin: 0 0 24px;">${escapeHtml(opts.inviterName ?? "A teammate")} invited you to join <strong>${escapeHtml(opts.companyName)}</strong> on Molly &mdash; the platform the team uses to share updates and stay close to ${ORG_NAME}. Set up your account and you're in.</p>

      ${primaryButton(link, "Set up your account →")}

      ${finePrint(`This link expires in <strong>${SETUP_TOKEN_TTL_DAYS} days</strong>. If you weren't expecting this invitation, you can safely ignore this email.`)}
      ${linkFallback(link)}
    `),
  });
  assertSent(result, "team-invite");
}

// B-354: `token: null` = the founder already has a Molly account with a
// password, so the email links to sign-in (/diligence; middleware sends a
// signed-out visitor through /login and back) instead of set-password, and
// drops the link-expiry line. Same subject, document list and questions.
export async function sendDiligenceInviteEmail(opts: {
  toEmail: string;
  companyName: string;
  token: string | null;
  isStellarEcosystem: boolean;
}) {
  const hasAccount = opts.token === null;
  const link = hasAccount ? `${BASE_URL}/diligence` : `${BASE_URL}/set-password?token=${opts.token}`;
  const listItem = (text: string) => `<li style="margin:0 0 8px;">${text}</li>`;
  const optional = `<span class="c-muted" style="color:${C.muted};">(if available)</span>`;

  const result = await resend.emails.send({
    from: FROM,
    replyTo: SUPPORT_EMAIL,
    to: opts.toEmail,
    subject: `${opts.companyName} — next step: due diligence`,
    html: emailWrapper(`
      ${eyebrow("Due diligence")}
      ${heading("We're moving forward")}
      <p style="margin: 0 0 16px;">Good news — we'd like to move ahead with an investment in <strong>${escapeHtml(opts.companyName)}</strong>. The next step is diligence. Here's what we'll ask for:</p>

      ${subheading("Documents")}
      <ul style="margin: 0 0 16px; padding-left: 20px;">
        ${listItem("A passport for each founder")}
        ${listItem(`Cap table / investor documents ${optional}`)}
        ${listItem(`Recent bank statements ${optional}`)}
        ${listItem(`Certificate of incorporation ${optional}`)}
        ${listItem(`Business license ${optional}`)}
      </ul>
      <p style="margin: 0 0 ${opts.isStellarEcosystem ? "8px" : "16px"};"><strong>Plus</strong> one quick question about where the company is incorporated.</p>
      ${opts.isStellarEcosystem ? `<p style="margin: 0 0 16px;"><strong>Plus</strong> two short written answers about why you're building on Stellar and your timeline.</p>` : ""}

      ${
        hasAccount
          ? // B-354 wording, approved by Joseph 2026-12-08.
            `<p style="margin: 0 0 24px;">We've added ${escapeHtml(opts.companyName)} to your existing Molly account &mdash; the same platform you'll use to share updates with us for as long as we're working together. Sign in and you can get started right away.</p>`
          : `<p style="margin: 0 0 24px;">We've set up ${escapeHtml(opts.companyName)}'s account on Molly &mdash; the same platform you'll use to share updates with us for as long as we're working together. Set a password and you can get started right away.</p>`
      }

      ${primaryButton(link, hasAccount ? "Sign in →" : "Get started →")}

      ${hasAccount ? "" : finePrint(`This link expires in <strong>${SETUP_TOKEN_TTL_DAYS} days</strong>.`)}
      ${linkFallback(link)}
    `),
  });
  assertSent(result, "diligence-invite");
}

// Part 18, WS44 (F36, Q61/Q63) — fired once, at the moment
// recomputeDiligenceCompletion flips completedAt from null to non-null.
// The founder's only guaranteed confirmation in this flow: there is no
// Submit button (JC-DD-F), so this email is the one closure signal that
// doesn't depend on the founder ever revisiting the page.
export async function sendDiligenceCompletedFounderEmail(opts: {
  toEmail: string;
  founderName: string | null;
  companyName: string;
}) {
  const link = `${BASE_URL}/diligence`;

  const result = await resend.emails.send({
    from: FROM,
    replyTo: SUPPORT_EMAIL,
    to: opts.toEmail,
    subject: `${opts.companyName} — all done`,
    html: emailWrapper(`
      ${eyebrow("Due diligence")}
      ${heading("All done")}
      <p style="margin: 0 0 16px;">Hi${opts.founderName ? ` ${escapeHtml(opts.founderName.split(" ")[0])}` : ""},</p>
      <p style="margin: 0 0 24px;">We're reviewing your documents and will be in touch soon. Thanks for getting everything in for <strong>${escapeHtml(opts.companyName)}</strong> &mdash; your documents and questionnaire are both complete.</p>

      ${primaryButton(link, "Review your submission →")}

      ${finePrint("Need to change something? You can still update your answers or replace a document any time before we're done reviewing.")}
    `),
  });
  assertSent(result, "diligence-completed-founder");
}

// Part 18, WS44 (F36, Q64) — TEAM_EMAIL, matching sendNewSignupNotification
// and sendUpdatePublishedEmail's admin-notification pattern exactly.
export async function sendDiligenceCompletedAdminNotification(opts: {
  companyName: string;
  founderName: string | null;
  founderEmail: string;
}) {
  const link = `${BASE_URL}/admin/diligence`;

  const result = await resend.emails.send({
    from: FROM,
    replyTo: SUPPORT_EMAIL,
    to: TEAM_EMAIL,
    subject: `Diligence complete: ${opts.companyName}`,
    html: emailWrapper(`
      ${eyebrow("Due diligence")}
      ${heading("Ready for review")}
      <p style="margin: 0 0 24px;">${escapeHtml(opts.founderName || opts.founderEmail)} has finished ${escapeHtml(opts.companyName)}'s diligence checklist &mdash; documents and questionnaire are both in.</p>

      ${fieldRows([
        ["Company", opts.companyName],
        ["Founder", opts.founderName ? `${opts.founderName} (${opts.founderEmail})` : opts.founderEmail],
      ])}

      ${primaryButton(link, "Review diligence →")}
    `, { internal: true }),
  });
  assertSent(result, "diligence-completed-admin");
}

export async function sendMemberAddedEmail(opts: {
  toEmail: string;
  inviterName: string | null;
  companyName: string;
  token: string;
}) {
  const link = `${BASE_URL}/set-password?token=${opts.token}`;

  const result = await resend.emails.send({
    from: FROM,
    replyTo: SUPPORT_EMAIL,
    to: opts.toEmail,
    subject: `You've been added to ${opts.companyName} on Molly`,
    html: emailWrapper(`
      ${eyebrow("Team invite")}
      ${heading("You're on the team")}
      <p style="margin: 0 0 24px;">${escapeHtml(opts.inviterName ?? "A teammate")} added you to <strong>${escapeHtml(opts.companyName)}</strong> on Molly. One quick step &mdash; set up your access &mdash; and everything's ready for you.</p>

      ${primaryButton(link, "Set up access →")}

      ${finePrint(`This link expires in <strong>${SETUP_TOKEN_TTL_DAYS} days</strong>. If you weren't expecting this, you can safely ignore this email.`)}
      ${linkFallback(link)}
    `),
  });
  assertSent(result, "member-added");
}

export async function sendWeeklyDigestEmail(opts: {
  toEmail: string;
  title: string;
  sections: { id: string; heading: string; content: string }[];
  todos: { text: string; completed: boolean; assigneeName: string | null; projectLabel?: string | null }[];
}) {
  const digestLink = `${BASE_URL}/admin/digest`;

  const sectionsHtml = opts.sections
    .filter((s) => s.content?.trim())
    .map(
      (s) => `
      <div style="margin-bottom: 24px;">
        ${subheading(escapeHtml(s.heading))}
        <div>${inlineEmailBody(sanitizeDigestHtml(s.content))}</div>
      </div>`
    )
    .join("");

  // A table, not display:flex (Gmail and Outlook ignore flex and gap): a 20px box,
  // then the text with who and which project on the same line, wrapping.
  const todoRow = (t: (typeof opts.todos)[number], last: boolean) => {
    const rule = `border-top:1px solid ${C.line};${last ? `border-bottom:1px solid ${C.line};` : ""}`;
    const box = t.completed
      ? `<td width="20" height="20" align="center" valign="middle" class="bg-btn b-accent btn-a" style="width:20px;height:20px;border:2px solid ${C.accent};border-radius:4px;background-color:${C.accent};color:${C.onAccent};font-size:12px;line-height:16px;">✓</td>`
      : `<td width="20" height="20" align="center" valign="middle" class="bg-card b-ctl" style="width:20px;height:20px;border:2px solid ${C.ctl};border-radius:4px;background-color:${C.card};font-size:12px;line-height:16px;">&nbsp;</td>`;
    const who = t.assigneeName
      ? ` <span class="c-muted" style="font-size:13px;color:${C.muted};display:inline-block;">— ${escapeHtml(t.assigneeName)}</span>`
      : "";
    const project = t.projectLabel
      ? ` <span class="c-muted" style="font-size:13px;color:${C.muted};display:inline-block;">· ${escapeHtml(t.projectLabel)}</span>`
      : "";
    return `<tr><td width="32" valign="top" class="b-line" style="width:32px;padding:14px 0 12px;${rule}"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr>${box}</tr></table></td><td valign="top" class="b-line ${t.completed ? "c-muted" : "c-ink2"}" style="padding:12px 0;${rule}font-size:16px;line-height:24px;color:${t.completed ? C.muted : C.ink2};"><span${t.completed ? ` style="text-decoration:line-through;"` : ""}>${escapeHtml(t.text)}</span>${who}${project}</td></tr>`;
  };

  const todosHtml =
    opts.todos.length > 0
      ? `<div style="margin-top: 8px;">
          ${subheading("This week's to-dos")}
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">${opts.todos
            .map((t, i) => todoRow(t, i === opts.todos.length - 1))
            .join("")}</table>
        </div>`
      : "";

  const result = await resend.emails.send({
    from: FROM,
    replyTo: SUPPORT_EMAIL,
    to: opts.toEmail,
    subject: opts.title,
    html: emailWrapper(`
      ${eyebrow("Weekly digest")}
      ${heading(escapeHtml(opts.title))}
      ${hairline()}

      ${sectionsHtml}
      ${todosHtml}

      <div style="margin-top: 32px;">
        ${primaryButton(digestLink, "View in Molly →")}
      </div>
    `),
  });
  assertSent(result, "weekly-digest");
}

export async function sendCommentNotificationEmail(opts: {
  toEmail: string;
  toName: string | null;
  commenterName: string | null;
  companyName: string;
  updateTitle: string;
  updatePeriod: string;
  commentSnippet: string;
  ctaLink: string;
  ctaLabel: string;
}) {
  const snippet =
    opts.commentSnippet.length > 200
      ? opts.commentSnippet.slice(0, 200) + "…"
      : opts.commentSnippet;

  const result = await resend.emails.send({
    from: FROM,
    replyTo: SUPPORT_EMAIL,
    to: opts.toEmail,
    subject: `New comment on ${opts.companyName}: ${opts.updateTitle}`,
    html: emailWrapper(`
      ${eyebrow("New comment")}
      ${heading(`Hi${opts.toName ? ` ${escapeHtml(opts.toName.split(" ")[0])}` : ""}, you have a reply`)}
      <p style="margin: 0 0 24px;"><strong>${escapeHtml(opts.commenterName ?? "Someone")}</strong> left a comment on <strong>${escapeHtml(opts.updateTitle)}</strong> (${escapeHtml(opts.updatePeriod)}) for <strong>${escapeHtml(opts.companyName)}</strong>:</p>

      ${softBlock(`<p style="margin:0;font-size:16px;line-height:24px;">${escapeHtml(snippet)}</p>`, "16px")}

      ${primaryButton(opts.ctaLink, opts.ctaLabel)}

      ${finePrint(`You're receiving this because you're a member of <strong>${escapeHtml(opts.companyName)}</strong> on Molly.`)}
    `, { preheader: opts.commentSnippet }),
  });
  assertSent(result, "comment-notification");
}

export async function sendLpOtpEmail(email: string, code: string) {
  const result = await resend.emails.send({
    from: FROM,
    replyTo: SUPPORT_EMAIL,
    to: email,
    subject: `Your ${ORG_NAME} access code`,
    html: emailWrapper(`
      ${eyebrow("LP portal access")}
      ${heading("Your access code")}
      <p style="margin: 0 0 24px;">Use this code to sign in to the ${ORG_NAME} fund report portal:</p>
      <p style="margin: 0 0 24px; text-align: center;">
        <span class="bg-soft c-ink" style="display:inline-block;padding:16px 24px 16px 29px;background-color:${C.soft};border-radius:6px;font-family:${FONT_MONO};font-size:32px;line-height:40px;font-weight:600;letter-spacing:0.15em;color:${C.ink};">${code}</span>
      </p>
      ${finePrint("This code expires in 10 minutes.", "0 0 8px")}
      ${finePrint("If you didn't request this, you can safely ignore this email.", "0")}
    `, { preheader: "Your code is inside. It expires in 10 minutes." }),
  });
  assertSent(result, "lp-otp");
}

export async function sendLpReportPublishedEmail(opts: {
  email: string;
  lpName?: string | null;
  fundName: string;
  reportTitle: string;
  note?: string | null; // WS54: optional per-publish admin note; absent/blank → no paragraph
}) {
  const link = `${BASE_URL}/lp`;
  const firstName = opts.lpName?.trim() ? opts.lpName.trim().split(" ")[0] : null;

  // WS54: plain-text note — escape, then preserve author line breaks. Empty/blank
  // yields no markup at all, so the email is byte-identical to today when omitted.
  const noteTrimmed = opts.note?.trim();
  const noteParagraph = noteTrimmed
    ? `\n      <p style="margin: 0 0 24px;">${escapeHtml(noteTrimmed).replace(/\n/g, "<br>")}</p>`
    : "";

  const result = await resend.emails.send({
    from: FROM,
    replyTo: TEAM_EMAIL,
    to: opts.email,
    subject: `Your ${opts.fundName} report is here`,
    html: emailWrapper(`
      ${eyebrow("Fund report")}
      ${heading(firstName ? `Hi ${escapeHtml(firstName)},` : "Hello,")}
      <p style="margin: 0 0 24px;">We've just published <strong>${escapeHtml(opts.reportTitle)}</strong>, our latest letter on how the fund is doing, plus a look at the portfolio companies behind the numbers.</p>${noteParagraph}

      ${primaryButton(link, "Read the report →")}

      ${finePrint("If you have a question, or even a disagreement, just hit reply.")}
      <p style="margin: 16px 0 0;">The ${ORG_NAME} team</p>
    `),
  });
  assertSent(result, "lp-report-published");
}

// Part 30, WS72 — admin broadcast to portfolio-company contacts.
// Person-scoped, never company-scoped (JC-BC-G): one address can be a
// contact at several targeted companies and gets ONE email (D7), so no
// company name may appear in the subject or greeting. `bodyHtml` is
// admin-authored TipTap HTML and is intentionally NOT escaped — the same
// trust boundary sendUpdatePublishedEmail already accepts; every
// plain-text field around it IS escaped (the F47 lesson).
/** The admin a broadcast goes out under (publisher, or tester for a test send). */
export interface BroadcastSender {
  name?: string | null;
  email?: string | null;
}

/** Address part of BROADCAST_FROM, so the per-sender From keeps the verified domain. */
function broadcastFromAddress(): string {
  const m = /<([^>]+)>/.exec(BROADCAST_FROM);
  return (m ? m[1] : BROADCAST_FROM).trim();
}

/**
 * "Jake at DFS <hello@dfs.vc>". Only the first name is used, stripped to letters,
 * spaces, apostrophes, dots and hyphens so it can never break the From header.
 * No usable name falls back to BROADCAST_FROM.
 */
export function broadcastFrom(sender?: BroadcastSender | null): string {
  const first = (sender?.name ?? "").trim().split(/\s+/)[0] ?? "";
  const safe = first.replace(/[^\p{L}\p{M}' .-]/gu, "").trim().slice(0, 40);
  if (!safe) return BROADCAST_FROM;
  return `${safe} at ${ORG_NAME} <${broadcastFromAddress()}>`;
}

/** Replies reach the sender, with the team inbox kept on them. */
export function broadcastReplyTo(sender?: BroadcastSender | null): string | string[] {
  const email = sender?.email?.trim().toLowerCase();
  if (!email || !/^[^\s@<>",;]+@[^\s@<>",;]+$/.test(email) || email === TEAM_EMAIL.toLowerCase()) return TEAM_EMAIL;
  return [email, TEAM_EMAIL];
}

export interface BroadcastMessage {
  email: string;
  recipientName?: string | null;
  subject: string;
  bodyHtml: string;
}

/** The broadcast's inner content, so the team copy can reuse it inside one frame. */
function broadcastContent(msg: BroadcastMessage): string {
  const firstName = msg.recipientName?.trim() ? msg.recipientName.trim().split(" ")[0] : null;
  return `
    ${eyebrow("From " + ORG_NAME)}
    ${heading(firstName ? `Hi ${escapeHtml(firstName)},` : "Hello,")}
    <div>
      ${inlineEmailBody(msg.bodyHtml)}
    </div>
    ${finePrint(`You're receiving this because ${ORG_NAME} works with your company. Just hit reply if you'd like to talk. Not useful to you? Reply and we'll take you off broadcasts.`, "32px 0 0")}
  `;
}

/**
 * Optional postal address for the broadcast footer (B-444). It lives in the
 * BROADCAST_POSTAL_ADDRESS env var, never in this public repo; unset = no line.
 * Read at send time so a Vercel change needs no code change.
 */
function broadcastPostalAddress(): string | undefined {
  return process.env.BROADCAST_POSTAL_ADDRESS?.trim() || undefined;
}

function broadcastHtml(msg: BroadcastMessage): string {
  return emailWrapper(broadcastContent(msg), { postalAddress: broadcastPostalAddress() });
}

/** One message, one recipient — the "send me a test copy" path (JC-BC-F). */
export async function sendCompanyBroadcastEmail(msg: BroadcastMessage, sender?: BroadcastSender | null) {
  const result = await resend.emails.send({
    from: broadcastFrom(sender),
    replyTo: broadcastReplyTo(sender),
    to: msg.email,
    subject: msg.subject,
    html: broadcastHtml(msg),
  });
  assertSent(result, "company-broadcast");
}

/**
 * One team copy per broadcast send (not per recipient), to each address in `to`
 * (Part 50: ticked admins, extra addresses, BROADCAST_COPY_EMAIL; see
 * src/lib/broadcast-copy-recipients.ts). Empty list means no copy. One message per
 * address, so nobody sees the others. NEVER throws: a failed copy must not block or
 * fail the broadcast. Returns how many copies went out.
 */
export async function sendBroadcastTeamCopy(opts: {
  to: string[];
  subject: string;
  bodyHtml: string;
  recipientCount: number;
  sender?: BroadcastSender | null;
}): Promise<number> {
  if (opts.to.length === 0) return 0;
  try {
    const n = opts.recipientCount;
    // Built once: same content for everyone (no recipientName, so "Hello," as before).
    const html = emailWrapper(`
        <p class="bg-soft c-muted" style="margin:0 0 24px;padding:12px 16px;background-color:${C.soft};border-radius:6px;font-size:13px;line-height:20px;color:${C.muted};">
          Team copy. This broadcast was sent to ${n} recipient${n === 1 ? "" : "s"}. This is not the recipient email; the greeting below is generic.
        </p>
        ${broadcastContent({ email: "", subject: opts.subject, bodyHtml: opts.bodyHtml })}
      `, { internal: true });
    const from = broadcastFrom(opts.sender);
    const replyTo = broadcastReplyTo(opts.sender);
    const res = await resend.batch.send(
      opts.to.map((to) => ({ from, replyTo, to, subject: `[Copy] ${opts.subject}`, html })),
      { batchValidation: "permissive" }
    );
    if (res.error) {
      console.error("Failed to send broadcast team copy:", res.error);
      return 0;
    }
    // Never log the addresses themselves.
    const failed = ((res.data as { errors?: { index: number }[] } | null)?.errors ?? []).length;
    if (failed) console.error(`Broadcast team copy: ${failed} of ${opts.to.length} not accepted`);
    return opts.to.length - failed;
  } catch (err) {
    console.error("Failed to send broadcast team copy:", err);
    return 0;
  }
}

/**
 * Chunked fan-out (JC-BC-E / F59). Batches of 100 via resend.batch.send
 * with permissive validation, so one bad address fails alone instead of
 * rejecting the whole batch — the F12 lesson, preserved at batch scale.
 * NEVER throws: returns one result per input message, in input order.
 */
export async function sendCompanyBroadcastEmails(
  messages: BroadcastMessage[],
  sender?: BroadcastSender | null
): Promise<{ email: string; ok: boolean; error?: string }[]> {
  const out: { email: string; ok: boolean; error?: string }[] = [];
  const from = broadcastFrom(sender);
  const replyTo = broadcastReplyTo(sender);
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    try {
      const res = await resend.batch.send(
        chunk.map((m) => ({
          from,
          replyTo,
          to: m.email,
          subject: m.subject,
          html: broadcastHtml(m),
        })),
        { batchValidation: "permissive" }
      );
      if (res.error) {
        // whole-chunk failure (auth, network, quota) — every message in it failed
        for (const m of chunk) out.push({ email: m.email, ok: false, error: String(res.error) });
        continue;
      }
      // Permissive mode reports per-message failures by their index in the
      // submitted chunk; every other index went out.
      const failed = new Map<number, string>(
        ((res.data as { errors?: { index: number; message: string }[] } | null)?.errors ?? []).map((e) => [e.index, e.message])
      );
      chunk.forEach((m, idx) =>
        failed.has(idx)
          ? out.push({ email: m.email, ok: false, error: failed.get(idx) })
          : out.push({ email: m.email, ok: true })
      );
    } catch (err) {
      for (const m of chunk) out.push({ email: m.email, ok: false, error: String(err) });
    }
  }
  return out;
}

// Part 37, WS111.4 (Q101 = B) — tells the admin who recorded a call that a
// draft digest is waiting. Caller lands with the Granola intake (WS109).
export async function sendDigestDraftReadyEmail(opts: {
  toEmail: string;
  meetingTitle: string;
  needsReviewCount: number;
  digestUrl: string;
}) {
  const n = opts.needsReviewCount;
  const reviewLine =
    n > 0
      ? `${n} item${n === 1 ? " needs" : "s need"} your review on the board before you send it.`
      : "Nothing needs review. Read it over and send it when you are ready.";

  const result = await resend.emails.send({
    from: FROM,
    replyTo: SUPPORT_EMAIL,
    to: opts.toEmail,
    subject: `Draft digest ready: ${opts.meetingTitle}`,
    html: emailWrapper(`
      ${eyebrow("Weekly digest")}
      ${heading("Your draft digest is ready")}
      <p style="margin: 0 0 16px;">Molly drafted a digest from <strong>${escapeHtml(opts.meetingTitle)}</strong>. It has not been sent to anyone.</p>
      <p style="margin: 0 0 24px;">${escapeHtml(reviewLine)}</p>
      ${primaryButton(opts.digestUrl, "Review draft →")}
    `, { internal: true }),
  });
  assertSent(result, "digest-draft-ready");
}

export async function sendTestEmail(toEmail: string) {
  const result = await resend.emails.send({
    from: FROM,
    replyTo: SUPPORT_EMAIL,
    to: toEmail,
    subject: "Molly email configuration test",
    html: emailWrapper(`
      ${eyebrow("System check")}
      ${heading("Email is working")}
      <p style="margin: 0 0 16px;">If you're reading this, your Molly email configuration is set up correctly. Transactional emails (approvals, rejections, and update notifications) will be delivered successfully.</p>
      ${finePrint(`Sent from: <strong>${escapeHtml(FROM)}</strong>`, "0")}
    `),
  });
  assertSent(result, "test");
}
