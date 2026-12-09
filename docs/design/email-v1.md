# Molly email, concept v1 (phone first)

Status: **design for Joseph's review, 2026-12-09.** Board card B-429. Author: Nisat. Nothing is built; Alvin builds it after Joseph approves. Mockup: `docs/design/email-v1.html` (open in a browser; no build step; Inter loads from Google Fonts and falls back to the system font offline). All names, companies, addresses and figures in it are placeholders; the sample broadcast body is invented text standing in for what an admin writes, everything else is Molly's real wording.

The problem, verified in `src/lib/email.ts`: every email goes through `emailWrapper`, a 600px table with 16px outer padding and 40px inner padding on each side, plus a 1px border, and no phone styles. On a 375px phone that is **261px of text**. Forwarded, the mail app's own margin and quote indent come off that again. The wrapper also still wears the old look (Paper, Cocoa, mono capitals, Space Grotesk and IBM Plex).

## 1. How to look at it

Tabs across the top: **Frame**, **Broadcast**, **Update published**, **Weekly digest**, **Forwarded**. Each shows a **375px phone** next to a **680px wide** window, as real iframes, so the media queries fire as they would on a phone. **Theme** flips light and dark. **Look: Before** shows today's wrapper with the same words (one caveat: I give it `img{max-width:100%}`, which today's code does not have; without it a 1200px image makes today's email 1200px wide). **Text column: Mark** draws the text edges and prints the measured width. The inbox row above each phone shows the preheader.

## 2. Decisions for Joseph

Recommendation first in each.

1. **Side padding on a phone: 16px (text 343px on a 375 phone).** Alternative 20px (335px), which is the app's phone gutter. 16 gives forwarded copies about 8px more text, and the mail app already adds its own margin. 600px and up: 32px.
2. **Buttons are full width on a phone, 48px tall, and shrink to fit on a wide window.** Alternative: always shrink to fit. Full width is the easiest thing to hit with a thumb.
3. **The coloured eyebrow goes neutral.** Today "Access Request" (rejection) is rust-red and the rest are blue. The new eyebrow is one quiet grey line for every email, so a rejection does not arrive with a red flag on it. Alternative: keep the red.
4. **Ship dark mode in the same pass.** Cost: one CSS block (about 3KB) and a second wordmark image. Without it, Apple Mail, Outlook apps and Gmail's own dark mode will invert the email on their own, and a dark wordmark on a dark background disappears. Alternative: light only now (the design stays the same; only section 8 is skipped).
5. **Do not load Inter as a web font.** The stack starts with Inter (used if installed) and then the phone's own font (San Francisco on iPhone, Roboto on Android), which is close. Today's wrapper imports three Google fonts: Gmail ignores them, and on Apple Mail each open makes a request to Google. Alternative: add a `<link>` for Inter; only Apple Mail would use it.
6. **Broadcasts have no button, and I did not add one.** The editor only has links, so the Frame tab shows the button and the broadcast shows links. If you want buttons in broadcasts, that is an editor change (out of scope here). I recommend not turning a "paragraph that is only a link" into a button automatically; authors would not expect it.
7. **Preheader (the grey line next to the subject in the inbox) is new hidden text, built from existing words:** the first real paragraph, cut at about 100 characters; the heading if there is none. No new copy written. Nosa can write specific ones later. Alternative: send no preheader and let mail apps pick the first words themselves, which today shows the eyebrow ("Access Approved") and sometimes the footer.
8. **Broadcast bodies reach the email unsanitised today.** The brief says the broadcast sanitiser keeps only http(s) and mailto links, but `sanitizeBroadcastHtml` is only called for the founders' in-app view; the email path sends `broadcast.body` as typed (the comment in `email.ts` says this is deliberate: an admin-written trust boundary). My rewriter (section 5) runs on that same HTML. Recommendation: leave this out of this card; if you want it, run the sanitiser before the rewriter (about 10 lines).

## 3. The numbers

| | Today | New |
|---|---|---|
| Text width, 375 phone, opened normally | 261 | **343** |
| Same, Gmail forward (about 12px page margin) | 237 | **319** |
| Same, Apple / iOS Mail forward (16px margin, quote bar, 12px indent) | 212 | **294** |
| Same, a reply to a forward (two quote levels) | 195 | **277** |
| Text width, 680 window (600 column) | 518 | **534** |
| Body text | 15/1.65, Plex | **16/24**, Inter |
| Buttons | 11px mono capitals, about 40px high | **16/20, 48px high** |

Today's column is measured by arithmetic (16+1+40 on each side); the new numbers are measured in the mockup. The forwarded margins are my approximation of each client; see section 7. Today's numbers are also the best case: one long link (the broadcast's URL has no `word-break`) or one full-size image makes today's column wider than the screen, and the text runs off the right edge (see **Before** on the Broadcast and Forwarded tabs). The new design wraps both.

## 4. The frame

**Structure.** A grey canvas, a white column, a grey footer on the canvas. On a phone the column is 100% wide with no border (the grey is never seen except as the footer band). From 601px: 32px of canvas above, 16px at the sides, the column becomes max 600px with a 1px hairline and an 8px radius, side padding 32px. Everything that carries colour (column, canvas, button) has an inline `background-color` and a `bgcolor` attribute on its own cell, never on `<body>`, because mail apps drop `<body>` when they forward.

```
canvas  #F4F5F7
  column  #FFFFFF   (phone: full width; 601px+: 600 max, hairline, radius 8)
    header     wordmark 88x28, padding 24 16 0
    content    padding 24 16 32     (601px+: 24 32 32)
  footer  on the canvas, padding 24 16 40, 13/20 muted
```

**Colour** (light is the app's own tokens from `globals.css`; dark is the app's dark tier; ratios computed live at the bottom of the Frame tab).

| Role | Light | Dark | Notes |
|---|---|---|---|
| Column | `#FFFFFF` | `#14171B` | |
| Canvas, footer band, soft blocks | `#F4F5F7` | `#0E1013` / `#20242A` | soft block = quote, code, note, access code |
| Hairline | `#E3E6EA` | `#2A2F36` | |
| Ink (headings) | `#15181D` | `#E9ECF0` | 17.8 / 15.2 |
| Ink 2 (body) | `#474D57` | `#A7AEB9` | 8.5 / 8.0 |
| Muted (meta, fine print, footer) | `#5A616C` | `#9AA1AC` | 5.7 on the footer band / 7.3 |
| Accent (links, button) | `#44688E` | `#7BA9DD` | 5.8 / 7.3 |
| Button label | `#FFFFFF` on accent | `#0C1522` on accent | 5.8 / 7.5 |
| Checkbox edge | `#858C97` | `#6E7681` | 3.4 / 3.9 (3:1 rule for glyphs) |
| Wordmark underscore | `#5B8DC5` | same | fixed brand Sky |

Old palette to new: paper → canvas; bone → hairline; cocoa → drop (no second hairline); obsidian → ink; tide → ink 2; muted → muted; sky → accent for text and buttons; laterite → unused.

**Type.** Stack: `Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif`. Mono (the access code only): `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`.

| Role | Size / line | Weight | Colour |
|---|---|---|---|
| Title (h1) | 24 / 30, -0.01em | 600 | ink |
| Section head (h2) | 18 / 26 | 600 | ink |
| Sub-head (h3) | 16 / 24 | 600 | ink |
| Body | 16 / 24 | 400 | ink 2 |
| Button | 16 / 20 | 600 | on accent |
| Eyebrow, field labels, table head | 13 / 18 | 600 (labels 400) | muted |
| Fine print, footer, link fallback | 13 / 20 | 400 | muted |
| Access code | 32 / 40 mono, 0.15em | 600 | ink |

No uppercase transforms and no tracked mono: the old capitals become the words as written. Wording keeps its case (see the Nosa list).

**Space** (4px steps). Paragraph gap 16; 24 before a button or fine print; 32 before sections and before the broadcast closing line. Wordmark 24 from the top, 24 to the content. h1 to what follows 12. Eyebrow to h1 4.

**Parts.**
- **Wordmark.** 88 x 28, left aligned, no DFS logo (the 2026-10-19 decision stands: "Molly only"). `alt="Molly"`. A light pair and a dark pair (section 8).
- **Button.** A table cell with the background colour and `mso-padding-alt`, holding an `<a>` with `display:inline-block; padding:14px 24px`. The whole 48px block is the link (not just the words). Radius 6, square in Outlook for Windows. Phone enhancement: table `width:100%`, link `display:block`. The old `<p>` around the button goes away (a table inside a `<p>` is invalid).
- **Divider.** A 1px `div` (`height:1px; line-height:1px; font-size:1px`), 24px margins. Used once in the digest today.
- **Field rows** (Name, Email, Company, Founder). No boxes. Label 13/18 muted over value 16/24 semibold, hairline between rows, 12px vertical padding, long values wrap.
- **Quote** (comment snippet). A soft block, 16px padding, 6px radius, 16/24. The old 3px left bar is gone: it looks like a mail app's own reply quote.
- **Access code.** Soft block, mono 32/40, `0.15em` spacing, centred. Left padding is 5px more than right to cancel the trailing letter space.
- **Team copy note** (broadcast copy). Soft block, 13/20 muted.
- **Lists** (diligence). 20px indent, 8px between items.
- **Link fallback.** 13/20 muted, the URL in accent, `word-break:break-all`. The wording stays.
- **Fine print.** 13/20 muted.
- **Footer.** The two existing lines, 13/20 muted, on the canvas, aligned to the text edge.

**Phone enhancement (media queries).** Everything works without them. `min-width:601px`: canvas padding, 32px side padding, hairline and radius on the column. `max-width:600px`: full-width button. Anything missing falls back to the phone layout, which is also the default.

## 5. The three emails

### Broadcast

Eyebrow ("From DFS"), greeting as h1 ("Hi Amara,"), the body, then the closing line (fine print, 32px above). The body is editor HTML. The editor's classes (`prose`, `max-w-full`, `text-primary`) do nothing in email, so today a pasted image is full size and links are browser blue. **Every tag needs inline styles**, and that cannot rely on the `<style>` block: Gmail's forward drops it. The mockup includes a working JavaScript rewriter (`inlineBody`, shown at the bottom of the page) that Alvin ports to TypeScript. The table:

| Tag | Inline style (essentials) |
|---|---|
| `p` | margin 0 0 16. Inside `li`: margin 0 (the editor puts a `<p>` in every list item). Inside `blockquote`: margin 0 0 12 |
| `h2` | 18/26, 600, ink, margin 32 0 8 |
| `h3` (and `h4`) | 16/24, 600, ink, margin 24 0 8 |
| `ul` / `ol` | margin 0 0 16, left padding 20 / 24 |
| `li` | margin 0 0 8 |
| `a` | accent, underlined, `word-break:break-word; overflow-wrap:anywhere` (a 190-character URL wraps) |
| `img` | `display:block; max-width:100%; height:auto; border-radius:6px; margin:16px 0` (no width: the editor does not store one) |
| `blockquote` | soft block, padding 16 16 4, radius 6, no left bar |
| `pre` / `code` | mono 14/20, soft block; `pre` uses `white-space:pre-wrap` so nothing scrolls sideways |
| `hr` | 1px top border in hairline, margin 24 0 |
| `strong`, `em`, `u`, `s`, `br` | left as they are |

It drops `class`, keeps `style` (the editor writes `text-align` and `margin-left` for alignment and indent) and appends it last so it wins, and passes unknown tags through untouched. Links inside running text cannot be 44px tall; they are underlined, 16px, on 24px lines, and iOS widens the touch area itself. Footer line "You're receiving this because DFS works with your company. Just hit reply if you'd like to talk." is unchanged.

### Update published (to the team)

Eyebrow ("Portfolio Update"), company as h1, meta line ("{title} · {period}", 14/20 muted), metrics, the founder's text (same rewriter), then the button. **Metrics:** no box, no zebra. A two-column table with a 13px head row ("Metric", "Value"), a hairline under every row, 12px vertical padding, the name wrapping on the left, the value right-aligned, `white-space:nowrap`, 600, tabular figures (applied where the client supports them), the unit in 13px muted. At 343px the longest name still fits on one line next to "48,200 USD".

### Weekly digest

Eyebrow, title as h1, divider, one block per section (h2 and the digest's `<p>` / `<br>` text, now 16/24 where it was 14), then "This Week's Todos" and the button. **The to-do list is rebuilt as a table.** It used `display:flex` and a `gap`, which Gmail and Outlook ignore. Each row: a 32px cell holding a 20px box with a 2px edge, 4px radius (ticked: filled accent with a white check), and a text cell where the text, then "— {assignee}" and "· {project}" (13px muted, on the same line, wrapping) follow. Completed rows strike through only the task text, in muted. Rows have 12px padding and a hairline each.

## 6. The forwarded view

Open **Forwarded** and pick an email. Three phone frames: **Gmail app forward** (about 12px margin; the `<style>` block is dropped, so only inline styles apply), **Apple / iOS Mail forward** (16px margin, quote bar and a 12px indent) and **a reply to a forward** (two levels, the narrowest I can imagine). Flip **Before** to compare. What makes the new design hold up:

- No fixed widths. The column is `width:100%; max-width:600px`, never `width="600"` (that sits only inside an Outlook-for-Windows conditional comment).
- The white column and the footer band carry their own backgrounds, so nothing depends on `<body>` or `<style>` surviving.
- No card chrome on a phone: no border, no radius, no grey canvas gutter around the column. A forwarded copy is not a box inside a box.
- Side padding 16 (the mail app adds its own margin).
- Long links wrap (`overflow-wrap:anywhere`), images are `max-width:100%`, `pre` wraps, tables are 100% wide with wrapping cells, no `display:flex`, no horizontal scroll anywhere.
- Hidden preheader text stays hidden when forwarded.

Known limit: `max-width:100%` on an image is ignored by Outlook for Windows, which would show a very wide image at its natural size. Storing an image's width at upload would fix it (an editor change; out of scope).

## 7. What I assume about each client

I could not run real clients. These are assumptions, marked where checked. Caniemail data checked on 2026-12-09: embedded `<style>` is **not** supported by Gmail's iOS and Android apps for non-Google accounts, and Gmail does not allow it inside `<body>`; `prefers-color-scheme` is supported by Gmail, Apple Mail, Outlook.com and the Outlook iOS and Android apps, and not by Yahoo, AOL or Outlook for Windows.

| Client | Assumption | What the design does |
|---|---|---|
| Gmail web / app, Google account | Honours `<style>` and media queries; dark mode via `prefers-color-scheme` | Full design |
| Gmail app, other-provider account (IMAP) | Ignores `<style>` entirely | The phone layout is the inline default, so it still reads right. No full-width button (stays auto width, 48px tall), no dark rules |
| Gmail forward | Compose editor drops the `<style>` block (my belief, not verified) | Inline styles carry everything |
| Apple Mail, iOS Mail | Full support, including dark; quotes forwards in a `blockquote` with an indent | Full design; section 6 |
| Outlook.com, Outlook iOS / Android | Supports `<style>`, media queries, `prefers-color-scheme` | Full design |
| Outlook for Windows (Word engine) | No media queries, no `max-width`, no border radius, no `prefers-color-scheme`, limited button padding | A 600px conditional table keeps the width; `mso-padding-alt` keeps the button's size; corners are square; light only |
| Yahoo, AOL | `<style>` works (Yahoo), dark queries stripped, they do their own darkening | Light design; colours are inline so their darkening has values to work with |
| Any client with images off | Alt text shows | `alt="Molly"` on the wordmark; body images carry the author's alt |

Other assumptions: iOS auto-links phone numbers and dates in blue (the `a[x-apple-data-detectors]` rule resets them to the surrounding colour); the Gmail iOS app and some others auto-enlarge small text (`-webkit-text-size-adjust:100%`); Gmail clips messages over about 102KB, and inline styles on every body tag add weight (see Alvin's notes).

## 8. Dark mode

- `<meta name="color-scheme" content="light dark">` and `supported-color-schemes`, plus `color-scheme: light dark` in the `<style>`: tells Apple Mail and Outlook to use our dark rules instead of inverting.
- One block inside `@media (prefers-color-scheme: dark)`. The values are the app's dark tier: column `#14171B` (not black), canvas `#0E1013`, text `#E9ECF0` (not pure white; 15.2:1 on the column), body `#A7AEB9`, links `#7BA9DD`. The button turns light blue with dark ink, as in the app. Every element with a colour carries a class (`c-ink`, `bg-card`, `b-line`, and so on) so the block can override the inline value with `!important`. The mockup's **Dark** button writes the same block unwrapped.
- **Wordmark.** Two images swapped by the same media query: dark letters for light mode, light letters for dark mode, both with the Sky underscore. Clients that darken on their own without `prefers-color-scheme` (Yahoo, some Gmail setups) leave the image alone, so dark letters could vanish; for that case export the light-mode PNG with a 1px white edge at about 70% opacity (invisible on white). I have not tested this in Gmail.
- Not fixable: images with a white background (a screenshot, a chart) stay white. Authors should know.

## 9. Notes for Alvin

**What changes.** Only `emailWrapper`, the small helpers (`eyebrow`, `heading`, `subheading`, `hairline`, `fieldRow`, `linkFallback`, `primaryButton`), the palette `C` and the three templates' own markup. The wording of all 19 emails does not change. The mockup's `wrapNew`, `NEW` (components) and `inlineBody` are reference code; copy the values, not the class names or the iframe plumbing.

**Hard to build, in order:**

1. **The body-tag rewriter.** A tag tokeniser (the regex in `broadcast-html.ts` works), a stack to know whether a `<p>` is inside an `<li>` or `<blockquote>`, `<code>` inside `<pre>`, nested `<li>`; keep the editor's `style` (text-align, margin-left) and append it last. Run it on the broadcast body, the update-published body, and the digest section text. Test with: a nested list, a blockquote with two paragraphs, a centred paragraph, an indented paragraph, an image, a link with `&` in its URL, a code block.
2. **A button that is a table.** Six templates wrap the button in `<p>${primaryButton(...)}</p>` (approval, team invite, diligence invite, diligence complete founder, member added, LP report; the rest call it bare): remove those wrappers. Outlook for Windows ignores `padding` on an inline `<a>`; `mso-padding-alt` on the cell is what keeps the size.
3. **Dark mode classes.** Every inline colour needs a class twin. Easy to miss: the `<span>` colours in the diligence list ("(if available)"), the metric unit, the assignee and project in the digest, the quote block. A test that fails if an inline `color:` or `background` value has no class would catch it.
4. **The wordmark.** `public/brand/molly-email-wordmark.png` has an **opaque Paper background**: on a white column it shows as a beige slab. Export transparent PNGs at 2x (176 x 56) from `docs/design/brand-assets/v3/molly/molly-wordmark.svg` (the SVG is `currentColor`-free: letters `#14140F`, underscore `#5B8DC5`; use `#15181D` for the light PNG and `#E9ECF0` for the dark one). A second path, with the same override pattern as `EMAIL_LOGO_PATH`, serves the dark one.
5. **The preheader.** A hidden `div` straight after `<body>`: `display:none; max-height:0; overflow:hidden; mso-hide:all; font-size:1px; line-height:1px; opacity:0`, the text (escaped), then about 45 copies of `&#847;&zwnj;&nbsp;` so mail apps do not pull the email's first words in after it. The mockup's `preheaderOf` is the rule.
6. **The digest to-do table** and the **metrics table** (section 5). Nested tables for the checkbox.
7. **Outlook for Windows ghost table.** `<!--[if mso]>` around the 600px column. Corners square, light only.
8. **Gmail's 102KB clip.** Inline styles add roughly 100 bytes per tag. A long broadcast with 300 tags adds about 30KB. Worth a check on the longest real broadcast; shorter `style` values if needed.
9. **Test plan.** Render all 19 emails through the new wrapper at 375 and 680, light and dark, and look at them (the helpers are shared, so one wrapper bug shows in all 19). Then send real copies to a Gmail (Google) account, a Gmail app with an IMAP account, Apple Mail on iPhone, and Outlook.com; forward each to yourself once. Check: no sideways scroll, the wordmark visible in dark, the button 48px, the preheader line right.
10. **Do not** use `display:flex`, `gap`, `calc()`, CSS variables or `rgba()` for anything that matters (the hairline is a solid hex on purpose).

**Also found while reading `email.ts` (not design, not changed):**
- `sendTestEmail` prints `FROM` unescaped inside `<strong>`. `FROM` is `Molly from DFS <hello@dfs.vc>`, so the browser reads `<hello@dfs.vc>` as a tag and the address disappears. `escapeHtml(FROM)` fixes it.
- A stale comment above the diligence invite says the wording is a placeholder awaiting approval. Joseph approved it on 2026-12-08.
- `sendDigestDraftReadyEmail` passes `escapeHtml(opts.digestUrl)` into `primaryButton`'s `href`: fine today, but the new button should escape in one place.

## 10. For Nosa: wording I noticed and did not change

None of this is in the design; the words are exactly as they are today. The brand is "DFS"; no "DFS Lab" is left in `email.ts`.

1. **Case.** Eyebrows and buttons are Title Case ("Access Approved", "Set Your Password →", "This Week's Todos"); headings and everything else in the app are sentence case. The old look hid it behind capitals; the new look shows it as written. Suggest sentence case everywhere ("Access approved", "Set your password →").
2. **Button wording.** "View in Dashboard →" is used for the team's update notice (it opens an admin company page, not a dashboard) and for the founder's comment notice (it opens the dashboard). "Review Application →", "Review Draft →", "Review Diligence →" and "Review Your Submission →" are four different shapes of the same idea.
3. **Subject lines** use three patterns: "Company — thing" (diligence), "[Company] Title — Period" (update), "Thing: detail" (diligence complete, digest draft, new access request). Pick one.
4. **Sign-offs.** The rejection ends "— The DFS Team"; the LP report ends "The DFS team".
5. **The footer** ("DFS | Molly, our portfolio platform / Questions? Reply to this email. It reaches a person.") is on the internal team notices too (new application, update published, diligence complete), where "Questions? Reply..." has no reader. The broadcast also goes out with no unsubscribe line or postal address; Joseph may want advice on whether that matters for these recipients.
6. **Apostrophes and dashes.** The access-code email uses a curly apostrophe (`didn&rsquo;t`); everything else is straight. Dashes are a mix of `&mdash;` with spaces and literal "—".
7. **Contractions.** The diligence "All done!" email says "We are reviewing your documents" in an email full of "we'll" and "you're". It also uses an exclamation mark, in a house voice that is meant to be calm ("All done!" and "— all done!").
8. **Reminder email:** "It genuinely helps us help you." reads as filler.
9. **"This Week's Todos"** → "To-dos" or "Tasks".
10. **New hidden text:** the preheader rule in decision 7 is new copy by construction (it is the first paragraph, but it appears in the inbox where it never did). Nosa decides whether to write specific ones.
11. **Image alt text.** The editor fills `alt` with the **file name** (`handleImageUpload` in `rich-editor.tsx`), so a broadcast image reads "IMG_4032.png" to a screen reader and when images are blocked. Wording and accessibility, both.

## 11. What I did not do, and what I could not check

- I did not design the other 16 emails one by one; they use the same parts. The Frame tab shows four more (new application, access code, comment, diligence invite). Alvin's 19 screenshots are the check.
- Not tested in real mail apps; section 7 lists what I assumed. The forwarded frames are my imitation of each client's chrome.
- `.visual/` screenshots from the mockup were looked at in light, dark, phone, before and forwarded; digest and frame tab in light.
- No product code touched; no change to what any email says or when it sends.
