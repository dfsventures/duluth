# Molly emails: wording pass v1 (proposal, nothing applied)

Card B-444. Written by Nosa, 2026-12-11. Starting point: `docs/design/email-v1.md` section 10 (11 items from Nisat). This file proposes exact old-to-new wording. **No code has changed.** Joseph approves, then Alvin applies.

Rules I held myself to: keep the meaning, change as little as needed, fix real inconsistencies, leave anything Joseph already approved unless it contradicts another approved line. The brand is "DFS". Sentence case in the app. Calm voice.

## How to read this

- **FIX** = a real inconsistency or error. 34 rows. 27 of them are one rule (sentence case); the other 7 are individual fixes.
- **POLISH** = optional. 9 rows.
- **OPT-B** = subject-line changes that only apply if Joseph picks option B in decision 2. 2 rows.
- Line numbers are `src/lib/email.ts` unless the row says otherwise.
- Email order is my estimate of how often each is read (broadcast, update published and weekly digest first, as asked). I have no open-rate data.
- Names in examples (Acme, Sam) are placeholders.

## Decisions for Joseph

Recommendation first on each.

**1. Unsubscribe line and postal address on broadcasts.** Not only wording, so I have not written it into any table.
Recommendation: **B + D below now, and ask a lawyer one question before sending to anyone outside the US.**

What I know: broadcasts currently end "You're receiving this because DFS works with your company. Just hit reply if you'd like to talk." They have no unsubscribe mechanism and no postal address. Recipients are portfolio founders and LPs who already deal with DFS, and replies reach a person (replies go to the sender plus the team inbox).

What I cannot judge: whether these count as "commercial" under US CAN-SPAM (operational notes to portfolio companies often do not, fund marketing does), and what applies to recipients in the UK, EU, Nigeria, Kenya or South Africa, where direct-marketing opt-out rules differ. That is a lawyer's call, not a copywriter's. Gmail and Yahoo's one-click-unsubscribe rule targets senders of about 5,000+ messages a day to Gmail, so Molly's volume does not trigger it. A missing unsubscribe at small volume costs you mainly goodwill and, if a recipient reports spam, sender reputation on the domain that also sends sign-in codes.

| Option | What it is | Cost | Risk it leaves |
|---|---|---|---|
| A. Do nothing | Reply is the opt-out | Zero | Legal exposure unknown; a recipient who wants out has no obvious way |
| B. A plain opt-out sentence | Add to the broadcast footer: "Not useful to you? Reply and we'll take you off broadcasts." Someone honours it by hand | One string change plus a habit. Needs someone to read replies and remove people (there is no suppression list, so a removed person could be re-added by the next import) | Manual; can be missed |
| C. A real unsubscribe | Link in the footer, `List-Unsubscribe` header, a stored opt-out that every send checks | About 1 to 2 days: schema (additive), a page, send-time filter, and a decision on which messages are optional vs operational (a founder who opts out must still get diligence and account emails) | Needs product decisions; Felix should scope it |
| D. Postal address in the footer | One line under the DFS line | One string change. Needs a real address from Joseph. It should live in an env var, not the public repo | None beyond showing the address |

My view: B and D are cheap, honest and match how DFS already talks to these people ("just hit reply"). C is right if broadcasts grow beyond portfolio contacts or reach LPs in regulated regions. Do not build C before the lawyer's answer.

**2. Subject-line pattern: change, or leave alone?**
Recommendation: **A, leave existing subjects alone, except the one with an exclamation mark.**

Why: several subjects are already in inboxes and some will be inside people's mail rules. "[Acme] Q3 update — Q3 2026", "New access request:", "Diligence complete:", "Draft digest ready:" and the "[Copy]" prefix on team copies are the likely filter keys: the team may have a label or rule on them. Renaming silently breaks that. Founder-facing subjects are mostly one-off, so changing them risks little but gains little too.

The three patterns are not really three mistakes. They split by who reads: team notices use a label (`Label: detail` or a `[Company]` tag), and emails addressed to a person read as a sentence. Writing that down as the rule for future emails fixes the drift at no cost.

- **A (recommended):** keep all subjects except "{Company} — all done!" (calm voice, row in the diligence table). Adopt the rule: team notices = `Label: detail`; messages to a person = a plain sentence.
- **B:** also rename the two outliers (update published, diligence invite). Marked OPT-B. If you pick B, tell the team first so they can update filters.

**3. Sentence case: yes or no?**
Recommendation: **yes.** Headings, body and the rest of the app are already sentence case. Title Case eyebrows and buttons ("Set Your Password →") are the odd ones out, and the new design shows them as written. 27 FIX rows depend on this answer. Proper nouns and acronyms keep their capitals (Molly, DFS, LP).

**4. Three smaller yeses** (recommended: yes to all)
- Internal footer on team notices (row group "Internal footer" below). It needs a small code change. I cannot tell whether anyone reads support@ replies, so say if I have this wrong.
- Cut "It genuinely helps us help you." from the reminder.
- Image alt text (product change, last section).

## Cross-cutting items

**Footer, founder-facing (no change):** "DFS | Molly, our portfolio platform / Questions? Reply to this email. It reaches a person." (lines 152 and 153). Fine where a person does read replies.

**Internal footer (POLISH, needs a code change).** For team notices, replace the second line. Proposed:

> DFS | Molly, our portfolio platform
> Team notice from Molly.

Applies to: new access request, update published, diligence complete (team), draft digest ready, broadcast team copy. Today `emailWrapper` has one fixed footer, so Alvin adds an option (see Alvin's section). Not applied to the admin comment notice, because it shares a template with the founder one.

**Punctuation convention (item 6).** One rule: straight apostrophes (as nearly everywhere today), and a spaced em dash with spaces on both sides, as in "Good news — you're in". The `&mdash;` entity and a literal "—" look identical on screen, so that is code tidiness, not a copy problem. The only visible inconsistency is the curly apostrophe in the access-code email (row in the LP access code table). I would not touch the other dashes: Joseph approved them.

**Preheaders (item 10).** I read the first paragraph each email would show in the inbox (rule: first paragraph after the eyebrow, 30+ characters, not a greeting, cut at about 100 characters). It reads fine in 15 of 17. Two read badly and get specific wording: the comment notice (ends in a colon, with the actual comment missing) and the access code (ends in a colon). Both are in their tables.

**Image alt text (item 11).** Last section; it is a product change.

---

## 1. Broadcast (to portfolio contacts, and the team copy)

Subject and body are written by the admin, so none of that is in scope. Eyebrow "From DFS" and the heading "Hi {first name}," stay.

| # | Where | Old | Proposed | Why | Type |
|---|---|---|---|---|---|
| 1.1 | 740, footer line | "You're receiving this because DFS works with your company. Just hit reply if you'd like to talk." | **No change.** Depends on decision 1 (option B would add one sentence after it) | Already warm and plain | n/a |
| 1.2 | 780-783 team copy, footer | Standard footer ("Questions? Reply to this email. It reaches a person.") | Internal footer: "Team notice from Molly." | The team copy goes to a team inbox, not a recipient | POLISH |

## 2. Update published (team notice)

| # | Where | Old | Proposed | Why | Type |
|---|---|---|---|---|---|
| 2.1 | 293 eyebrow | Portfolio Update | Portfolio update | Sentence case | FIX |
| 2.2 | 304 button | View in Dashboard → | Open company page → | It opens an admin company page, not a dashboard. Same label is on the admin comment notice, same destination | FIX |
| 2.3 | footer | Standard footer | Internal footer | Team notice | POLISH |
| 2.4 | 291 subject | [Acme] Q3 update — Q3 2026 | Update published: Acme, Q3 update (Q3 2026) | One team-notice pattern. **Only if option B.** Likely a filter key | OPT-B |

## 3. Weekly digest

Subject is the admin-written digest title, so nothing to change.

| # | Where | Old | Proposed | Why | Type |
|---|---|---|---|---|---|
| 3.1 | 579 eyebrow | Weekly Digest | Weekly digest | Sentence case | FIX |
| 3.2 | 566 section heading | This Week's Todos | This week's to-dos | Sentence case; "Todos" is not a word anywhere else in the product. "Tasks" would also work, but the app's own list name decides it: if the app says "to-dos" use this | FIX |

The button "View in Molly →" is already sentence case and stays.

## 4. Comment notification

Two buttons, set in `src/app/api/updates/[id]/comments/route.ts`, not in `email.ts`. Note on Nisat's item 2: the founder's button is "View Comment →" and opens the update page; the *admin's* button is "View in Dashboard →" and opens the admin company page. So it is the two team-facing emails (this one and update published) that share the wrong label.

| # | Where | Old | Proposed | Why | Type |
|---|---|---|---|---|---|
| 4.1 | 616 eyebrow | New Comment | New comment | Sentence case | FIX |
| 4.2 | route.ts:127 (founder) | View Comment → | View comment → | Sentence case; label is accurate | FIX |
| 4.3 | route.ts:155 (admin) | View in Dashboard → | Open company page → | Same label as 2.2, same destination, wrongly named | FIX |
| 4.4 | preheader (code derives it from the first paragraph) | "Sam left a comment on Q3 update (Q3 2026) for Acme:" | The comment itself, first 100 characters, e.g. "Can you share the churn number behind this?" | The inbox line currently stops on a colon, before the thing the reader wants | POLISH |

## 5. Update reminder

| # | Where | Old | Proposed | Why | Type |
|---|---|---|---|---|---|
| 5.1 | 353 button | Submit an Update → | Submit an update → | Sentence case | FIX |
| 5.2 | 351 | "...A few honest lines — wins, blockers, numbers — is plenty. It genuinely helps us help you." | "...A few honest lines — wins, blockers, numbers — is plenty." | The last sentence is filler; the line before it already says what to send | POLISH |
| 5.3 | 355 fine print | "...configured update reminders for Acme. Reply to this email if you have any questions." | "...configured update reminders for Acme." | The footer right below already says "Questions? Reply to this email." | POLISH |

## 6. LP report published

| # | Where | Old | Proposed | Why | Type |
|---|---|---|---|---|---|
| 6.1 | 673 eyebrow | Fund Report | Fund report | Sentence case | FIX |
| 6.2 | 677 button | Read the Report → | Read the report → | Sentence case | FIX |

Sign-off "The DFS team" (line 680) is the form the others should match (see 15.2).

## 7. LP access code

| # | Where | Old | Proposed | Why | Type |
|---|---|---|---|---|---|
| 7.1 | 637 eyebrow | LP Portal Access | LP portal access | Sentence case; LP stays capitalised | FIX |
| 7.2 | 644 | didn&rsquo;t (curly) | didn't (straight) | Every other email uses a straight apostrophe | FIX |
| 7.3 | preheader | "Use this code to sign in to the DFS fund report portal:" | "Your code is inside. It expires in 10 minutes." | Ends on a colon; the useful fact is the expiry. The code itself stays out of the preview (lock screens) | POLISH |

## 8. Access approved

| # | Where | Old | Proposed | Why | Type |
|---|---|---|---|---|---|
| 8.1 | 227 eyebrow | Access Approved | Access approved | Sentence case | FIX |
| 8.2 | 232 button | Set Your Password → | Set your password → | Sentence case | FIX |

## 9. Team invite

| # | Where | Old | Proposed | Why | Type |
|---|---|---|---|---|---|
| 9.1 | 375 eyebrow | Team Invite | Team invite | Sentence case | FIX |
| 9.2 | 379 button | Set Up Your Account → | Set up your account → | Sentence case | FIX |

## 10. Added to a company (existing teammate)

| # | Where | Old | Proposed | Why | Type |
|---|---|---|---|---|---|
| 10.1 | 515 eyebrow | Team Invite | Team invite | Sentence case | FIX |
| 10.2 | 519 button | Set Up Access → | Set up access → | Sentence case | FIX |

## 11. Diligence invite

| # | Where | Old | Proposed | Why | Type |
|---|---|---|---|---|---|
| 11.1 | 409 eyebrow | Due Diligence | Due diligence | Sentence case | FIX |
| 11.2 | 431 buttons | Sign In → / Get Started → | Sign in → / Get started → | Sentence case | FIX |
| 11.3 | 407 subject | Acme — next step: due diligence | Next step for Acme: due diligence | Removes the dash pattern. **Only if option B** | OPT-B |

The stale comment at line 426 and the "(if available)" list are fine; the body wording was approved on 2026-12-08.

## 12. Diligence complete (to the founder)

| # | Where | Old | Proposed | Why | Type |
|---|---|---|---|---|---|
| 12.1 | 458 eyebrow | Due Diligence | Due diligence | Sentence case | FIX |
| 12.2 | 459 heading | All done! | All done | Calm house voice: no exclamation | FIX |
| 12.3 | 456 subject | Acme — all done! | Acme — all done | Same. A subject that already sits in an inbox, but it is sent once per company, so the filter risk is low | FIX |
| 12.4 | 461 body | "We are reviewing your documents and will be in touch soon." | "We're reviewing your documents and will be in touch soon." | The rest of the email, and the product, uses contractions | FIX |
| 12.5 | 463 button | Review Your Submission → | Review your submission → | Sentence case | FIX |

## 13. Diligence complete (team notice)

| # | Where | Old | Proposed | Why | Type |
|---|---|---|---|---|---|
| 13.1 | 486 eyebrow | Due Diligence | Due diligence | Sentence case | FIX |
| 13.2 | 495 button | Review Diligence → | Review diligence → | Sentence case. Same "Review + noun" shape as 14.2 and 16.2, which is fine, so I am not merging them | FIX |
| 13.3 | footer | Standard footer | Internal footer | Team notice | POLISH |

## 14. New access request (team notice)

| # | Where | Old | Proposed | Why | Type |
|---|---|---|---|---|---|
| 14.1 | 320 eyebrow | New Application | New application | Sentence case | FIX |
| 14.2 | 328 button | Review Application → | Review application → | Sentence case | FIX |
| 14.3 | footer | Standard footer | Internal footer | Team notice | POLISH |

## 15. Access request declined

| # | Where | Old | Proposed | Why | Type |
|---|---|---|---|---|---|
| 15.1 | 248 eyebrow | Access Request | Access request | Sentence case | FIX |
| 15.2 | 252 sign-off | — The DFS Team | The DFS team | Matches the LP report sign-off; no leading dash, lowercase "team" | FIX |

## 16. Draft digest ready (team notice)

| # | Where | Old | Proposed | Why | Type |
|---|---|---|---|---|---|
| 16.1 | 863 eyebrow | Weekly Digest | Weekly digest | Sentence case | FIX |
| 16.2 | 867 button | Review Draft → | Review draft → | Sentence case | FIX |
| 16.3 | footer | Standard footer | Internal footer | Team notice | POLISH |

## 17. Email test (Settings)

| # | Where | Old | Proposed | Why | Type |
|---|---|---|---|---|---|
| 17.1 | 880 eyebrow | System Check | System check | Sentence case | FIX |

## Item 2 in one line

"Review Application", "Review Diligence", "Review Draft" and "Review Your Submission" are the same shape (verb plus noun), so after sentence case I would leave them. The real fault was "View in Dashboard →" (rows 2.2 and 4.3).

## Count

- FIX: 34 (27 sentence case, 7 individual: 2.2, 4.3, 7.2, 12.2, 12.3, 12.4, 15.2)
- POLISH: 9 (4.4, 5.2, 5.3, 7.3, and the internal footer on 1.2, 2.3, 13.3, 14.3, 16.3)
- OPT-B: 2 (2.4, 11.3)
- Product change, not wording: image alt text

---

## For Alvin

**Pure string changes in `src/lib/email.ts`** (rows 2.1, 2.2, 3.1, 3.2, 4.1, 5.1, 5.2, 5.3, 6.1, 6.2, 7.1, 7.2, 8.1, 8.2, 9.1, 9.2, 10.1, 10.2, 11.1, 11.2, 12.1 to 12.5, 13.1, 13.2, 14.1, 14.2, 15.1, 15.2, 16.1, 16.2, 17.1, and the OPT-B subjects 2.4, 11.3 if chosen). Line numbers are in the tables.

**String changes outside `email.ts`:** rows 4.2 and 4.3 are in `src/app/api/updates/[id]/comments/route.ts` lines 127 and 155 (`ctaLabel`).

**Need a code change:**
- **Internal footer** (1.2, 2.3, 13.3, 14.3, 16.3). `emailWrapper(content)` has one fixed footer (lines 152 to 153). Add an optional second argument, e.g. `emailWrapper(content, { internal: true })`, that swaps the second line to "Team notice from Molly." Callers: `sendNewSignupNotification`, `sendUpdatePublishedEmail`, `sendDiligenceCompletedAdminNotification`, `sendDigestDraftReadyEmail`, and the team copy in `sendBroadcastTeamCopy`.
- **Preheader override** (4.4, 7.3). `preheaderOf` only derives the line from the first paragraph. Add an optional `preheader` string to `emailWrapper` that wins when given; `sendCommentNotificationEmail` passes the snippet, `sendLpOtpEmail` passes "Your code is inside. It expires in 10 minutes."
- **Image alt text** (below).

**Tests that assert old strings** (grep of `src/lib/__tests__`):
- `email-escaping.test.ts:92`: `"Sign In →"` becomes `"Sign in →"`.
- `lp-report-published-email.test.ts:52`: `html.indexOf("Read the Report")` becomes `"Read the report"`.
- OPT-B only: `email-escaping.test.ts:154` (`[${NAME}] T & <U> — Q1 <2>`) and lines 80 and 88 (`${NAME} — next step: due diligence`).
- Subjects I do **not** change but that tests pin, so you will not need to touch them: `email-escaping.test.ts:50` (new access request), `:58` (invited you to join), `:134` (new comment), `:231` (draft digest ready); `company-broadcast-email.test.ts:153` (`[Copy] Hi`).
- `email-design.test.ts:151`: the reminder preheader test expects "It's been 45 days since your last update, and we'd love to hear how things are going." The first sentence is unchanged by 5.2, so it should still pass. Run it to be sure.
- `fixtures/email-samples.ts:124` has `ctaLabel: "View in Dashboard →"`. Change it to "Open company page →" so the fixture matches real use. It is a fixture, not an assertion.
- I found no test asserting any eyebrow, "All done!", "We are reviewing", the footer text, "This Week's Todos" or the sign-offs. The full suite will tell you about any snapshot I could not see.

Also: `docs/design/email-v1.html` is the mockup and shows the old Title Case wording. Update it only if Joseph wants the mockup kept in step.

## Image alt text (item 11): description for Alvin and Joseph, no code

**Today:** `src/components/ui/rich-editor.tsx:164` sets `alt: file.name` when someone uploads an image, so a screen reader and an email client with images blocked read "IMG_4032.png". Broadcasts already sent keep that text.

**Proposal, in two parts:**
1. **At upload:** do not pre-fill the file name. Leave alt empty and, in the editor, show a small optional field next to the image: "Describe this image for people who can't see it." If the author skips it, alt stays empty.
2. **When the email is built** (the HTML rewriter in `src/lib/email-body.ts`; I did not find any `alt` handling there, so check where `img` is processed): if alt is empty, or looks like a file name (ends in .png, .jpg, .jpeg, .gif, .webp or .heic, or matches `IMG_` or `DSC` followed by digits), write `alt=""`. An empty alt is read as "decorative" and skipped, which beats reading out a file name. This also fixes images already in saved drafts.

**Why not a generic fallback such as "Image"?** It adds noise to every image and says nothing. Silence is better than a wrong description.

**What Joseph decides:** whether to show the optional description field (small UI change, wording above is mine) or only do part 2 (smallest change, no new field).

## Notes from applying (Alvin, 2026-12-11)

Where the code differs from, or goes beyond, the tables above:
- Image alt text: both parts were built (Joseph approved "everything as recommended"). The field shows under the editor toolbar while an image is selected, placeholder "Optional".
- The postal address line (decision 1, D) shows on broadcasts to recipients only, not on the team copy, which carries the internal footer.
- `src/app/admin/reports/[id]/page.tsx`: the note field's placeholder quoted the old "Read the Report" button label; it now says "Read the report".
- Not changed (outside email, not in the tables): the diligence page in the app still says "All done! We are reviewing your documents…".
