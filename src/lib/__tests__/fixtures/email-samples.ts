// B-429: one call per email type, with placeholder data only (public repo).
// Shared by email-design.test.ts and scripts/visual/render-emails.ts.

import type * as Email from "@/lib/email";

type EmailModule = typeof Email;

const LONG_URL =
  "https://example.com/events/2026/december/founder-office-hours/agenda-and-sign-up-sheet?utm_source=broadcast&amp;utm_medium=email&amp;utm_campaign=quarterly-notes-for-portfolio-founders";

// A 1200 x 630 image with no width in the HTML (the editor stores none). Inline, so screenshots need no network.
const SAMPLE_IMG =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#DCE3EB"/><text x="600" y="330" font-family="Arial" font-size="40" fill="#6B7A8C" text-anchor="middle">Sample image, 1200 x 630</text></svg>`
  );

/** Editor-shaped broadcast HTML: headings, lists with a <p> in each item, links, an image, a quote, a rule, code. */
export const SAMPLE_BROADCAST_BODY = `<p>Thanks for the work this quarter. A few notes on what is coming up, and where we could use your help.</p><h2>What is coming up</h2><p>We are planning <strong>three</strong> things before the end of the year, and one thing we would like you to <em>start</em> now:</p><ul><li><p>Founder office hours, open to every company in the portfolio</p></li><li><p>A written update from each company, even a short one, by the 15th</p></li><li><p>A call with the team to plan next year, booked through the <a target="_blank" rel="noopener noreferrer nofollow" class="text-primary underline" href="https://example.com/calendar">shared calendar</a></p></li></ul><h3>How to get on the calendar</h3><ol><li><p>Open the <a href="https://example.com/office-hours">office hours page</a> and pick a slot</p></li><li><p>Add a line about what you want to cover</p></li><li><p>Confirm by replying to the invite</p></li></ol><p style="text-align: center">A centred line from the editor.</p><p style="margin-left: 2em">An indented line from the editor.</p><img src="${SAMPLE_IMG}" alt="Calendar for December showing three office hours blocks"><blockquote><p>Honestly the most useful hour I spent all quarter.</p><p>A founder at another portfolio company</p></blockquote><hr><p>The full agenda and sign-up sheet is here: <a href="${LONG_URL}">${LONG_URL}</a></p><p>Questions about any of it? Write to <a href="mailto:office-hours@example.com">office-hours@example.com</a>, or use the reference <code>OH-2026-12</code> if you are asking about a booking.</p>`;

/**
 * A very long broadcast for Gmail's ~102KB clip: about 4,500 words and 900 tags
 * (roughly five times the longest note the team is likely to send).
 */
export function longBroadcastBody(): string {
  const para =
    "<p>This quarter the portfolio grew in ways worth writing down. Several companies closed new customers, two raised money, and most of you sent an update on time. Here is a <a href=\"https://example.com/notes\">link to the notes</a> and a <strong>short summary</strong> of what we heard.</p>";
  const list = "<ul><li><p>One thing that went well this quarter</p></li><li><p>One thing that did not</p></li><li><p>One thing we can help with</p></li></ul>";
  let out = "";
  for (let i = 1; i <= 40; i++) out += `<h2>Section ${i}</h2>${para}${para}${list}`;
  return out;
}

const UPDATE_BODY = `<p>Revenue grew again this quarter and we closed two new enterprise customers.</p><h3>Highlights</h3><ul><li><p>Signed two enterprise contracts, both annual</p></li><li><p>Cut onboarding from three weeks to nine days</p></li><li><p>Hired a head of customer success</p></li></ul><h3>Blockers</h3><p>Hiring a second backend engineer is taking longer than planned. We would welcome introductions.</p>`;

export interface EmailSample {
  name: string;
  /** Uses resend.batch.send instead of resend.emails.send. */
  batch?: boolean;
  send: (m: EmailModule) => Promise<unknown>;
}

export const EMAIL_SAMPLES: EmailSample[] = [
  { name: "approval", send: (m) => m.sendApprovalEmail("jo.sample@example.com", "SAMPLE_TOKEN_Wk3pQ9xT1vLr7sBn2HdYc5aUe8GfZm4JiOq6RtNy0Vs") },
  { name: "rejection", send: (m) => m.sendRejectionEmail("jo.sample@example.com") },
  {
    name: "update-published",
    send: (m) =>
      m.sendUpdatePublishedEmail({
        companyName: "Acme Ltd",
        companyId: "c1",
        updateId: "u1",
        title: "Quarterly update",
        period: "Q3 2026",
        body: UPDATE_BODY,
        metrics: [
          { name: "Monthly recurring revenue", unit: "USD", value: 48200 },
          { name: "Active customers", unit: null, value: 312 },
          { name: "Gross margin", unit: "%", value: 71 },
          { name: "Cash runway", unit: "months", value: 18 },
        ],
      }),
  },
  { name: "new-signup", send: (m) => m.sendNewSignupNotification("jo.sample@example.com", "Jo Sample") },
  {
    name: "update-reminder",
    send: (m) => m.sendUpdateReminderEmail({ toEmail: "jo@example.com", founderName: "Jo Sample", companyName: "Acme Ltd", daysSinceLastUpdate: 45 }),
  },
  {
    name: "team-invite",
    send: (m) => m.sendTeamInviteEmail({ toEmail: "sam@example.com", inviterName: "Jo Sample", companyName: "Acme Ltd", token: "SAMPLE_TOKEN" }),
  },
  {
    name: "diligence-invite",
    send: (m) => m.sendDiligenceInviteEmail({ toEmail: "jo@example.com", companyName: "Acme Ltd", token: "SAMPLE_TOKEN", isStellarEcosystem: false }),
  },
  {
    name: "diligence-invite-existing-account",
    send: (m) => m.sendDiligenceInviteEmail({ toEmail: "jo@example.com", companyName: "Acme Ltd", token: null, isStellarEcosystem: true }),
  },
  {
    name: "diligence-complete-founder",
    send: (m) => m.sendDiligenceCompletedFounderEmail({ toEmail: "jo@example.com", founderName: "Jo Sample", companyName: "Acme Ltd" }),
  },
  {
    name: "diligence-complete-admin",
    send: (m) => m.sendDiligenceCompletedAdminNotification({ companyName: "Acme Ltd", founderName: "Jo Sample", founderEmail: "jo@example.com" }),
  },
  {
    name: "member-added",
    send: (m) => m.sendMemberAddedEmail({ toEmail: "sam@example.com", inviterName: "Jo Sample", companyName: "Acme Ltd", token: "SAMPLE_TOKEN" }),
  },
  {
    name: "weekly-digest",
    send: (m) =>
      m.sendWeeklyDigestEmail({
        toEmail: "team@example.com",
        title: "Weekly digest: week of Dec 7",
        sections: [
          { id: "s1", heading: "Portfolio news", content: "<p>Two companies published updates this week. Both reported growth in recurring revenue.</p><p>One company is behind on its update and has been reminded.</p>" },
          { id: "s2", heading: "Fundraising", content: "<p>Three companies are in conversations with new investors.<br>Introductions are open for one of them.</p>" },
        ],
        todos: [
          { text: "Send the follow-up note to the company that is behind on its update", completed: false, assigneeName: "Jo Sample", projectLabel: "Acme Ltd" },
          { text: "Share the investor introductions", completed: false, assigneeName: "Sam Sample", projectLabel: null },
          { text: "Review the draft quarterly letter", completed: true, assigneeName: "Alex Sample", projectLabel: "Fund report" },
          { text: "Book the December office hours", completed: true, assigneeName: null, projectLabel: null },
        ],
      }),
  },
  {
    name: "comment",
    send: (m) =>
      m.sendCommentNotificationEmail({
        toEmail: "jo@example.com",
        toName: "Jo Sample",
        commenterName: "Sam Sample",
        companyName: "Acme Ltd",
        updateTitle: "Quarterly update",
        updatePeriod: "Q3 2026",
        commentSnippet:
          "Thanks for the detail on onboarding. Could you say more about what changed between week one and week three? It would help us explain it to the other companies.",
        ctaLink: "https://molly.example.com/dashboard",
        ctaLabel: "Open company page →",
      }),
  },
  { name: "lp-otp", send: (m) => m.sendLpOtpEmail("lp@example.com", "482916") },
  {
    name: "lp-report",
    send: (m) =>
      m.sendLpReportPublishedEmail({
        email: "lp@example.com",
        lpName: "Pat Sample",
        fundName: "Sample Fund I",
        reportTitle: "H2 2026 letter",
        note: "A short note from the team.\nSecond line.",
      }),
  },
  {
    name: "broadcast",
    send: (m) =>
      m.sendCompanyBroadcastEmail(
        { email: "amara@example.com", recipientName: "Amara Sample", subject: "Notes from this quarter", bodyHtml: SAMPLE_BROADCAST_BODY },
        { name: "Sam Sample", email: "sam@example.com" }
      ),
  },
  {
    name: "broadcast-batch",
    batch: true,
    send: (m) =>
      m.sendCompanyBroadcastEmails([{ email: "amara@example.com", recipientName: null, subject: "Notes from this quarter", bodyHtml: SAMPLE_BROADCAST_BODY }]),
  },
  {
    name: "broadcast-team-copy",
    batch: true,
    // Part 50: `to` is the Broadcast copies list. The pre-B-429 email.ts the visual
    // word check loads ignores `to` and reads BROADCAST_COPY_EMAIL instead.
    send: (m) =>
      m.sendBroadcastTeamCopy({ to: ["copy@example.com"], subject: "Notes from this quarter", bodyHtml: SAMPLE_BROADCAST_BODY, recipientCount: 12 }),
  },
  {
    name: "digest-draft-ready",
    send: (m) =>
      m.sendDigestDraftReadyEmail({ toEmail: "sam@example.com", meetingTitle: "Monday portfolio meeting", needsReviewCount: 3, digestUrl: "https://molly.example.com/admin/digest/d1" }),
  },
  { name: "test-email", send: (m) => m.sendTestEmail("sam@example.com") },
  {
    name: "broadcast-long",
    send: (m) => m.sendCompanyBroadcastEmail({ email: "amara@example.com", recipientName: "Amara Sample", subject: "A very long note", bodyHtml: longBroadcastBody() }),
  },
];
