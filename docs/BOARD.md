# Molly board

This file is written by Lou from the board. Edit cards in Lou, not here: the next export replaces this file. Lou never commits it. Sections run In progress, Planned, Ideas, then Done for the last 30 days; cards are in board order.

## In progress

- B-391 · Repo audit: private text in files and history, and fork readiness (0.5 day)
  > Joseph asked (2026-12-08): make sure nothing private is leaked in the public repo and that all docs are up to date for readers and forkers. Felix audits: (1) private text in the CURRENT files (code, tests, scripts, seed, docs); (2) git history exposure (report only; any rewrite is Joseph's call); (3) fork readiness (README, SETUP, DFS/DFS Lab wording, org config); (4) pre-commit hook word-list coverage and install story for other clones.
  >
  > ---
  > Done by Felix (local commits, not pushed): 00d46a1 (placeholders in current files: test comment name, a prod record id, machine paths, real tracker details in the plan; screenshot scripts now use the home folder), 6306ecc (SETUP/README match the code; hook example file fixed), ea4c9fa (Part 48 in docs/IMPLEMENTATION_PLAN.md, F214–F225, WS189–WS191, Q182–Q183; ROADMAP Open now). Tests 2660 pass, typecheck clean, lint old warnings only; shoot:mock checked.
  >
  > Open: H-1355 (Q182 history rewrite, rec: no), H-1356 (Q183 remove real counts, rec: yes). Cards B-392 (WS189 hook), B-393 (WS190 fork code fixes; .env.example refresh needs Joseph, agents are blocked on .env*), B-394 (WS191, only if Q183 = A). Joseph: add the missing B-355 categories to his local .confidential-terms. Next free: WS192, F226, Q184.
- B-394 · WS191 · Real counts out of docs and code · docs/IMPLEMENTATION_PLAN.md
  > Q183 = A, Q182 = no rewrite (Joseph, 2026-12-08).
  > Step 1 (code, Alvin): a03af85, not pushed.
  > Step 2 (docs, Felix): 6d089c9 "Docs (B-394): real counts out of the docs", not pushed. ROADMAP, IMPLEMENTATION_PLAN and four docs/design files. Q182/Q183 marked answered in Part 48; WS189/WS190 marked not started; WS191 status noted. New finding F226 (the earlier audit missed counts in Parts 7, 30-31, 36, 41-45). Next free: WS192, F227, Q184.
  > Step 3 (left): card B-90's notes still hold production counts; the lead edits that card text, then re-exports docs/BOARD.md.

## Planned

- B-392 · WS189 · Hook hardening · docs/IMPLEMENTATION_PLAN.md
- B-393 · WS190 · Fork-readiness code fixes · docs/IMPLEMENTATION_PLAN.md

## Done

- B-90 · Part 45: founder-update tools for Marge (plan) (6.5 d (build)) · done 12 Nov 2026
  > Felix plans Molly's side of Marge MWS-31 (file emailed founder updates into Molly; Marge may create a company with no founder). Request: marge docs/IMPLEMENTATION_PLAN.md ~6631–6890. Joseph said go 2026-11-12. Plan only; build needs Joseph's approval. Prod counts (Joseph's read-only check): most ledger rows have no linked company, over half of those have broadcast contacts; no company is without members.
  >
  > Plan written and committed 95e8454 (not pushed): Part 45 in docs/IMPLEMENTATION_PLAN.md, workstream cards B-91..B-97, ROADMAP line. Build ≈ 6.5 days. Decisions answered by Joseph 2026-11-12, all A: H-321 keep investor links already sent unchanged; H-322 show status, "No founder in Molly" replaces Remind; H-323 admins can remove updates filed from email. Recorded in the plan and ROADMAP. Only build approval remains. Contract module for Marge: src/lib/marge-tools/portco-contract.ts (exists once WS150.1 is built).
- B-91 · WS148 · Schema, shared rules, and the metric-ownership fix (0.75 day) · docs/IMPLEMENTATION_PLAN.md · done 12 Nov 2026
  > WS148 d54167c, WS149 d083169, WS150 95d5197 committed locally, NOT pushed. 1812 tests, tsc, lint (no new), build green. Waiting for Joseph's later steps: db push, push, flags (not requested yet).
- B-92 · WS149 · Shared write functions (1.5 days) · docs/IMPLEMENTATION_PLAN.md · done 12 Nov 2026
- B-93 · WS150 · The six Marge tools (1.5 days) · docs/IMPLEMENTATION_PLAN.md · done 12 Nov 2026
- B-94 · WS151 · Companies with no founder, filed updates and removal in the web app (1 day) · docs/IMPLEMENTATION_PLAN.md · done 13 Nov 2026
  > WS151 ae74fed, WS152 090ad5f, WS153 e9c440c, WS154 (guard test) committed locally, NOT pushed. 1828 tests, tsc, build green; lint = 12 existing warnings. Needs Joseph: db push, push, flags, click-test.
- B-95 · WS152 · Investor links already sent stay as they were (Q140 A) (0.25 day) · docs/IMPLEMENTATION_PLAN.md · done 13 Nov 2026
- B-96 · WS153 · A founder who signs up later joins the existing company (Marge Q-PU9 (a)) (1 day) · docs/IMPLEMENTATION_PLAN.md · done 13 Nov 2026
- B-99 · Part 45 follow-up: Marge's optional contract extras (0.5 d) · done 13 Nov 2026
  > Built locally, not pushed. Code 91d41ec, docs 5a084e2. Tests 1832/1832, tsc, lint, build clean. Contract file blob 37b6c08. Tell Marge the new contract commit (91d41ec) once pushed. Open: H-344 (trailer amend on 91d41ec).
- B-97 · WS154 · Tests, guard test and turn-on (0.5 day) · docs/IMPLEMENTATION_PLAN.md · done 16 Nov 2026
- B-117 · Show the founder's words under each Marge-tagged figure (no hover) (0.25 day) · done 16 Nov 2026
  > Joseph 2026-11-16: yes, show the quote as a small grey line under each tagged figure, admins only; Nisat to sign off on the design first. Hover title tooltip didn't work for him (H-430 step 3).
- B-116 · Edit Marge-filed updates any time; figure tags survive edits (0.5 day) · done 16 Nov 2026
  > Joseph 2026-11-16: tags must survive edits; admins can edit Marge-filed (EMAIL_VIA_MARGE) updates at any time (founder updates keep the 3-day rule). No db change.
- B-113 · "From attached file" tag on figures Marge reads from an attachment (0.5 day) · done 16 Nov 2026
  > Joseph said yes 2026-11-16. Optional per-figure origin ("email" | "attachment") on update_create metrics only; absent = email. New nullable MetricValue column, so a db push comes before the code push. metric_value_set doesn't take the field. Tell Marge the field name, commit and live status after the push.
- B-124 · Plan: Molly redesign in Lou's layout and feel (~21 d (build, ~16 if admin only)) · done 16 Nov 2026
  > So I want to do this big redesign of Molly and I need it to look like so I just need to look more modern and have the kind of UI and UX of Lou right so if he has the same UI and UX of Lou that would just be perfect
  >
  > ---
  > Plan: docs/PLAN-1.md (commit 8816ca8, local, not pushed). WS155–WS168 are cards B-125..B-138. Findings F161–F167. ROADMAP entry and F161 annotation are in the same commit.
  > Open decisions (recommended answer in brackets): H-458 who first [A: team screens first, founders/LPs later], H-459 how much of Lou's look [B: Lou's layout and greys, Molly's Sky blue and wordmark, light default plus dark switch], H-460 switch or all at once [A: stages behind an admin-only switch], H-461 Nisat mockup first [A: yes].
  > Plan only. Building needs Joseph's go after the decisions.
- B-125 · WS155 · Design concept: four screens, light and dark (1 day) · docs/PLAN-1.md · done 16 Nov 2026
  > Concept approved by Joseph 2026-11-16. Final edits in 203d258 (local, unpushed): markers A only, Blocked status/column, dog-ear on pane action card, Mark as unblocked primary, Nosa final words applied. Files: docs/design/redesign-v1.{html,md}, redesign-v1-copy.md. Not browser-tested (no browser here): please open the HTML once.
- B-126 · WS156 · New-look switch, tokens, Inter and the AA test (1.5 days) · docs/PLAN-1.md · done 16 Nov 2026
- B-127 · WS157 · Hard-coded colour sweep and the wordmark (1 day) · docs/PLAN-1.md · done 17 Nov 2026
  > Built locally (not pushed). Gates: 1903 tests, tsc, lint (no new warnings), build. Old look identical by construction (tokens hold the old literals); new --color-mark/--color-toast/--select-chevron tokens added. Guard test no-hardcoded-colour.test.ts lists exceptions.
- B-128 · WS158 · App shell: sidebar, header bar, full-width main (1.5 days) · docs/PLAN-1.md · done 18 Nov 2026
  > Built as 5883a08, pushed 2026-11-16. Gates: 1915 tests, tsc, lint (no new warnings), build. Shell is CSS-variant driven (v2:), so markup is the same in both looks. Filter bar built but not wired into DataTable (moved to WS160). First nav item still reads Dashboard until WS161.
  >
  > Joseph's first look (light mode, 2026-11-16) found 3 gaps against the plan, to fix before done:
  > 1. "Search or jump to" wraps onto two lines (sidebar.tsx:290, no nowrap/truncate).
  > 2. Shortcut label says "Ctrl K" on Mac; plan step says ⌘K (sidebar.tsx:292, command-palette.tsx:139 hard-coded).
  > 3. Header bar stops at the centred column (max-w-6xl) on wide screens; mockup has it spanning the whole main area. Pages themselves go full width in WS160/WS161.
  > Still unchecked: dark mode, Tab/skip link, phone drawer.
- B-164 · Redesign: density and spacing review by Nisat (before the dense lists) (0.5 day) · done 18 Nov 2026
  > Joseph, 2026-11-16: everything in the new look felt too tight. Nisat reviewed (e3f6a08: docs/design/redesign-v1-density.md + Density toggle in the mockup). Joseph APPROVED as proposed (H-490 A): comfortable only, rows 44, nav 32, buttons/inputs 36, bars 52, gutter 24, text 14px.
  > Built: 166567d (interim, me), 898288f (Alvin: applied section 5.1 to the built shell/components), d29d0d7 (me: PLAN-1 + redesign-v1.md sizes, --row-h renamed --list-row-h). 1948 tests, tsc clean. H-493 = push + look.
- B-167 · Plan: bring the remaining admin pages into the new look (0.25 day (plan)) · done 18 Nov 2026
  > Joseph 2026-11-17: yes, Felix adds workstreams to PLAN-1 for admin pages it doesn't cover (providers, links, portfolio-contacts, broadcasts(+[id]), digest(+[id], new), settings, reports(+[id], preview), funds list, audit, diligence), small lists first. Plan only.
  >
  > ---
  > Plan done (docs only, local, not pushed):
  > - e93bbdd: written by a second, parallel Felix session (Sonnet). Adds WS169–WS172 + F168–F170. Cards B-168 (WS169, 1.25 d), B-169 (WS170, 1 d), B-170 (WS171, 2 d), B-171 (WS172, now 2.25 d).
  > - 61d0778 (this session): findings F171–F177. WS172's report-preview step is corrected: a founder wrapper can't keep the LP look, so it uses a same-origin frame (+0.25 d). Settings header fix added to WS171. Seed rows for the screenshot check added. ROADMAP annotated.
  > Extra pages found: LPs, Add company, admin update composer, New memo, Memo template. All are in WS169/WS172. No decisions filed. Next free numbers: WS173, F178, Q147.
- B-168 · WS169 · Simple lists on the shared table: Funds, Fund Reports, Broadcasts, Weekly Digest, and LPs (1.25 days) · docs/PLAN-1.md · done 18 Nov 2026
- B-194 · New look: design audit of every admin page (leftovers and poor pages), one list for Joseph (0.5 day) · done 21 Nov 2026
  > Step 2 of Joseph's three-step reset, approved 2026-11-19. Nisat reviews every admin page in the new look against the old look, at 1920 and 1440, from screenshots, and writes one numbered punch list to docs/design/admin-audit-v1.md. It covers what looks poorly done, what's missing or left over (for example a disabled Send on a sent broadcast, grey audience rows, the boxed recipient list), with a proposed fix and severity for each. Joseph approves the list before step 3 (one round of fixes by Alvin).
- B-193 · New look: one page frame for every admin page (margins, centred column, aligned header) (1 day) · done 21 Nov 2026
  > BUILT d078cad (local, unpushed). One page frame in AppShell + globals.css (new look only): gutter 48px from 1024px, 64px from 1600px (phone 20, tablet 24 unchanged); widths narrow 720 / page 1104 / detail 1056 / detail-wide 1296 / wide + full uncapped; column centred; header bar on the same column. 2137 tests, tsc, lint (no new warnings). Shots .visual/20261119-190608 (new look; old look .visual/20261119-185723). Not seen: broadcast and report editors (Tiptap SSR dev crash). Awaiting push + Joseph's look.
- B-195 · New look: fix all 46 audit findings (shared pieces first, then Must, Should, Nice) (3 days) · done 21 Nov 2026
  > Step 3 of the reset. Joseph said "Yes to all." on 2026-11-19 to docs/design/admin-audit-v1.md: every look-only fix plus all ten behaviour items (#37, #24/#25, #43, #44, #14, #18, #41, #40, #42, #33). Alvin builds it, in commits by phase. Afterwards: a Nosa pass on any new wording (the Providers rename, Message/Delivery tabs, Audit Log labels), a phone pass, then a push.
- B-216 · New look: Nisat draws the three page types (list, detail, editor) to a pixel spec · done 21 Nov 2026
  > Joseph 2026-11-19, comparing the old and new Updates list, report editor and preview: "See how the old look is so much cleaner? … I feel the attention to detail is bad." Nisat drew the three page types (docs/design/page-types-v1.{html,md}); Joseph: "Yes to all. And please make sure all pages are aligned."
  >
  > Build (local commits, not pushed):
  > - f933c02: shared pieces and all list pages.
  > - 9ffa788: all detail pages.
  > - b0d5583: all editor and form pages on one top bar (broadcast draft, report editor, report preview with no Edit report button, update composer, new digest, new memo, memo template, add company).
  > - 3a6f3af: fixes from the final checks (phone editor bar, phone filter row, phone detail headers).
  >
  > Checks done: the alignment check shows no flags for List, Detail and Editor at 1440 and 1920 over every admin page (.visual/20261120-011908, 012219, 013036). Phone shots for every admin page looked at (.visual/20261120-004722, 005153, 005815, 010223). Old look sample unchanged (.visual/20261120-010632). 2144 tests, tsc, lint (12 old warnings only).
  >
  > Waiting on: push plus Joseph's look.
- B-175 · Memo page redesign: Nisat concept, then build · done 21 Nov 2026
  > Direction B Dossier BUILT 121d758 (local, unpushed). 2089 tests, tsc clean, lint no new warnings. Not yet seen in a browser: shoot --pages memo (new + old look, wide + phone, light + dark, and print). Round/Ask not built (no schema field yet; panel rows are a list, so two can be added later).
- B-129 · WS159 · Core components in the new look (1.5 days) · docs/PLAN-1.md · done 21 Nov 2026
  > Built 9520bc3 (Alvin) + 069d694 (my fix: badge rule targeted bare .badge, which no element has). Plan amended 491993c (one-line empty state, no-wrap buttons, from Joseph's WS158 check). Verified: 1947 tests, tsc clean, lint no new warnings; identity colours/hash match the mockup exactly. Local build not run. H-487 = push + look.
  > Known trade-offs: sector/stage tags drawn with Badge lose their tint under v2 (glyph + word); Button v2 heights override call-site heights; mono caps set directly at call sites (e.g. table headers) stay until WS160/WS163; toast dots unchanged (contrast).
- B-130 · WS160 · Dense lists and the side pane (2.5 days) · docs/PLAN-1.md · done 21 Nov 2026
  > WS160 lists + pane. Built b2b8b35 + 586dbd1 (pushed, H-499). Follow-ups a1659f2, 847605c and 367e870 pushed (H-500). Alignment follow-ups were checked in local screenshots: eb358be, 0a3b8f3, 635c1b6, f92cdaa and 948ac75, plus the toolkit df3293c. Push and check: H-514. Open: the Deal Ledger on wide screens (scrolls inside the 1104 column; rec: wide tables use the full width).
- B-169 · WS170 · Audit Log and Portfolio Contacts on the shared table (1 day) · docs/PLAN-1.md · done 21 Nov 2026
  > WS170 built 6ab818b (local, unpushed). 2029 tests, tsc, lint (no new warnings) and build pass. Not yet seen in a browser: needs setup.ts reseed, then shoot keys audit, contacts, contacts-links.
- B-131 · WS161 · "Needs you": the admin home as an inbox (1.5 days) · docs/PLAN-1.md · done 21 Nov 2026
  > WS161 built 17523e6 (local, unpushed). 2054 tests, tsc, lint (no new warnings) and build pass. Not yet seen in a browser: needs setup.ts reseed (adds one finished diligence answer), then shoot --pages dashboard (also takes needs-you-pane-behind and needs-you-pane-alert).
- B-132 · WS162 · Team Board and Memo board in Lou's board style (1.5 days) · docs/PLAN-1.md · done 21 Nov 2026
  > WS162 built 7aabbca (local, unpushed). 2070 tests, tsc and lint clean (no new warnings). Not yet seen in a browser: shoot --pages board,memos --looks new,old --viewports wide,phone. Check: Blocked tile dog-ear, pane with Mark as unblocked, drag, Alt+arrows, Undo, quick-add, memo tiles.
- B-133 · WS163 · Detail pages: company, update, memo, fund (2 days) · docs/PLAN-1.md · done 21 Nov 2026
  > Memo, company and update pages built earlier. Fund page built b600ce7 and Deal Ledger detail page built in a second local commit (not pushed; 2115 tests, tsc and lint clean). Not yet seen in a browser: shoot --pages fund,deal --looks new,old --viewports desktop,phone. Fund main column is 960 (not 720) because the deals table needs ~900.
- B-170 · WS171 · Service Providers, Investor Links, Diligence and Settings (2 days) · docs/PLAN-1.md · done 21 Nov 2026
  > WS171 built and committed locally: b3708e4 + f0223cf (not pushed). 2125 tests, tsc clean, lint no new warnings. Screenshots reviewed with data: .visual/20261119-164230 and .visual/20261119-164404. Deviation: Providers chips are Vetted and Rejected only (Pending is its own table).
- B-172 · Stop other sites framing Molly pages (clickjacking, F177) (0.25 day) · done 21 Nov 2026
  > Joseph said yes 2026-11-17. Only the memo share route sets frame protection; no X-Frame-Options / CSP frame-ancestors elsewhere (checked next.config, middleware/proxy). Add frame-ancestors 'self' (or DENY) site-wide via next.config headers, keeping same-origin framing for the WS172 report-preview iframe. Check share pages and any embed needs first.
- B-171 · WS172 · Editors and forms: digest, broadcast and report pages, and the create forms (2.25 days) · docs/PLAN-1.md · done 21 Nov 2026
  > WS172 built cf778e4 (local, unpushed). 2137 tests, tsc clean, lint no new warnings. Screenshots reviewed: .visual/20261119-171630 (new + old, desktop + phone, light + dark). npm run build not run. Deviation: RichEditor pages crash in dev on Tiptap SSR error (pre-existing); shots used a temporary patch, not committed.
- B-221 · Small leftovers from the new-look admin pass · done 23 Nov 2026
  > Form labels 14px, Audit rows on phone, Generate digest sparkle icon, report "Type @ to mention" hint, company edit form wording, shoot script skipping slow lists.
  >
  > Built e15cf57 (local, not pushed). 2163 tests, tsc and lint pass. Before shots .visual/20261123-143421, after .visual/20261123-143829. Left: plain labels written by hand (digest notes, links, providers…) are still 12px; the one-line fix is in globals.css, which was off limits this pass.
- B-134 · WS164 · Keyboard and palette parity (0.75 day) · docs/PLAN-1.md · done 23 Nov 2026
  > WS164 built 661bf9c (local, not pushed). 2160 tests, tsc and lint pass (no new warnings); the old-look snapshot is unchanged. Layered Esc: palette → menu → drawer → full page back to the list (with the pane open) → pane → filters. f opens the palette on "Filter: " (only on new-look pages whose list has a search box). Palette adds "Filter this list" / "Filter: <text>", and "Open <company>" opens the pane on Companies. Approve shows an A hint and a approves in the approvals pane; R and E were already done. The ? sheet lists the new keys (new look only). Shots: .visual/20261121-165318 (? sheet, approvals pane with the A hint) and .visual/20261121-165717 (palette on Companies, f → Filter: acme → list filtered). Not covered by shots: Esc order by hand, Esc back from a full page.
- B-135 · WS165 · Founder screens (stage 2) (3 days) · docs/PLAN-1.md · done 23 Nov 2026
  > Founder screens in the new look (WS165). Four commits on claude/dfs-portfolio-platform-TZMWC, not pushed: dd8b698 (shell, sidebar, scope marker), 835c3e6 (dashboard), 9323bd2 (updates list, detail, composer), bc114f5 (the rest: From DFS, metrics, planner, links, profile, documents, team, providers, diligence, setup wizard).
  >
  > Checks: 2,187 tests pass, type check clean, lint shows only old warnings. The 390px phone check shows no sideways scroll and no tap target under 44px on every founder page shot. The old look is unchanged in old-vs-new shots (.visual/20261123-153845 and -154003).
  >
  > Left / found:
  > - The planner scenario page was not screenshotted (the seeded founder has no scenarios).
  > - Existing bug, not fixed: a fresh load of /links or /team stays on the loading skeleton (stale loader). Filed as its own card.
  > - The admin's own phone tap targets were not touched.
  >
  > Waiting on Joseph to confirm, then push.
- B-136 · WS166 · LP portal and sign-in pages (stage 2) (1 day) · docs/PLAN-1.md · done 23 Nov 2026
  > LP portal, sign-in pages and home in the new look (WS166). Built as 32cf471 (local, not pushed). Push it together with the founder commits (H-679), not after: it fixes a scope leak in dd8b698 (SurfaceSync marked <body> as new-look on LP, auth and the report preview frame).
  >
  > Done: LP layout, library, report (720 column, 14/22 prose), LP sign-in form, AuthLayout + /login /signup /set-password, home. Old look unchanged. Share links, /investors, preview frame and emails stay out (scope test updated). 2188 tests, tsc pass; no new lint warnings.
  >
  > Screenshots checked: .visual/20261123-155520 (home, login, signup, LP sign-in) and .visual/20261123-155735 (LP library, report, print). Report prints white with dark text in light and dark themes. 390px: no sideways scroll, no tap target under 44px in the new look.
  >
  > Open: H-685 LP header logo (DFS vs _Molly; kept DFS). Existing /set-password hydration error (SUPPORT_EMAIL read in client code) not fixed.
- B-137 · WS167 · Accessibility and regression pass (1 day) · docs/PLAN-1.md · done 23 Nov 2026
  > Committed 01dca7b, not pushed. All tests pass, typecheck is clean and lint shows only the known older warnings.
  >
  > Fixed in the new look only:
  > - Focused buttons showed no ring. Cause: the shadow token was set to none. Fixed.
  > - Checkboxes, segmented buttons and LP sign-in fields now get a ring.
  > - Faded placeholders were about 2:1 contrast; now 6.25 in light and 6.91 in dark.
  > - Fields are tied to their labels, counts read with meaning, and icon buttons have names.
  > - Memo section jumps no longer smooth-scroll under reduced motion.
  > - Memo prints light in dark mode.
  > - Phone list links were 15px tall; now 25px.
  > - New tests: reduced motion, the scoping of share links, /investors and emails, and the contrast pairs.
  > - The shoot script has a new --focus flag.
  >
  > Left for a decision:
  > - Composer and report title fields show only a caret on focus.
  > - Table list-mode ARIA structure.
  > - On phones the pane does not block the list behind it.
  > - Companies phone may scroll sideways (unconfirmed).
  > - The old look has the same invisible-ring bug.
  > - The update composer's attach-files input does nothing.
  >
  > Joseph: push, then run the keyboard and VoiceOver checklist in the report.
- B-138 · WS168 · Make it the default and remove the old look (1 day) · docs/PLAN-1.md · done 24 Nov 2026
  > Built and committed, not pushed: 05a5673 (one look, switch gone, preview frame in the LP look), ea92456 (old-look code removed from every page and shared part), 7df9ee3 (docs and ROADMAP), d185f14 (unused useNewLook hook deleted).
  >
  > Tests 2232 pass, tsc clean, build passes, lint has only the old warnings. Screenshots match the before shots. The only differences are the sidebar footer (the switch is gone) and the report preview (now the LP look). Share links, /investors and emails are pixel-identical.
  >
  > Different from the plan: the old tokens, the fonts, the scope attribute and the v2: class prefix stay, because share links and /investors still use them and must not change. data-look is gone.
  >
  > Left for a follow-up: some components are now dead (old memo header pieces, the report preview banner prop). Waiting on: Joseph's push and a check on the live site.
- B-233 · Founder update writer: make "Attach files" work · done 24 Nov 2026
  > The file input in the update composer (src/app/updates/new/page.tsx ~line 339) had no handler, so picking files did nothing. Joseph approved fixing it 2026-11-23.
  >
  > Built in a9b19c2 (local, not pushed). Picked files show as a list with Remove. Files of a type the server refuses show the reason and block save. They upload through the existing Documents upload, linked to the update, right after Save/Publish creates it. Each row shows Uploading, Attached or an error. If any fail, the composer stays open with Retry and Go to update. No database, storage or API change. 2242 tests pass and typecheck is clean. Lint was held for Joseph (H-706). Shots: .visual/20261123-232406 (f-update-attach__*). Not shot: the uploading and failed-after-save states, which need real storage. Linked files show on the update page for founders and admins. They are not on investor share links or in the publish email (unchanged).
- B-176 · Memo round and ask fields, filled by Marge from the deck · done 30 Nov 2026
  > Joseph said YES on 2026-11-18: add two optional memo fields, round and ask. They show in the new memo page's facts panel (direction B), can be edited in Details, and Marge fills them from the deck.
  >
  > BUILT 2026-11-24 by Alvin: commit 9aed19c (local, not pushed). 2262 tests and tsc pass. Schema Memo.round / Memo.ask (String?). Marge: memo_create gains optional round/ask; memo_get returns them; new memo_update_meta (round/ask only, dm_write). Audit: MEMO_ROUND_ASK_CHANGED, shown as "Memo round or ask changed". Local reseed H-734 done; screenshots checked in .visual/20261124-162112 (memo page + Details, desktop/phone, light/dark): rows show after Access, inputs in Details, no sideways scroll, alignment no flags. Order to ship: lint, prod db push, git push, then tell Marge's lead. Lint not run.
- B-249 · Show update attachments on investor share links · done 30 Nov 2026
  > Joseph said yes (2026-11-24): files attached to an update show as download links on its investor share link page. Founders still can't delete after saving (Joseph: No). Not in the publish email.
  >
  > Built in e1ddb2c (local, not pushed). Attachments list after the update body on /share/[token]; downloads go through /api/share/[token]/attachment/[docId], which re-checks the link and the file every time and then redirects to a 1-hour signed URL. Internal, archived and other updates' files never show. No schema/env change. 2262 tests, tsc, lint and build all pass.
  >
  > Screenshots checked (.visual/20261124-162953): share-files-open shows only the two allowed files, the update with no files is unchanged, long names are cut short on phone, no sideways scroll, rows 44px. The share page without files matches the earlier shots.
  >
  > Next: push e1ddb2c, then a live check (a real attachment downloads; a made-up file id gives 404).
- B-252 · Share links from hand-picked updates show "December 1969" · done 30 Nov 2026
  > A share link built from chosen updates with no date range shows "December 1969 – December 1969" under its title (empty period read as 1970-01-01). Joseph said fix it (2026-11-24).
- B-262 · Three small follow-ups: archived share images, old-look cleanup, /links with no company · done 30 Nov 2026
  > Joseph approved 2026-11-30. 1) /api/share/[token]/doc/[docId] must not serve archived (or internal) files. 2) Remove dead old-look code (old memo header pieces, report preview banner prop, memo-details.tsx if unused). 3) /links stays on skeleton when the user has no company.
  >
  > Built (local, unpushed): a5f6063 (share inline images refuse archived + internal), 7606ae6 (dead code removed: memo-header, section-nav, memo-details, ui/breadcrumb, ReportView previewBanner), fcb3329 (/links empty state with no company). 2262 tests and tsc pass. Screens before .visual/20261130-064450, after .visual/20261130-064915: no visible change. Lint and build not run. Found: the inline-image route doesn't check link.revokedAt (attachment route does) — not changed, needs a decision.
- B-273 · Polish round: title-field focus, phone pane, Companies phone scroll, digest email escaping · done 30 Nov 2026
  > Joseph approved 2026-11-30. From the accessibility pass leftovers.
  >
  > Built by Alvin, 4 local commits, not pushed:
  > - 8581fdb: title fields (update composer, report, broadcast subject) get a 2px accent underline on focus (5.8:1 light, 7.3:1 dark). It also shows on a mouse click, because browsers treat text fields that way.
  > - 6c4ef80: on phones the side pane is a full-screen sheet; the list behind is blocked; focus moves into it; Esc and Back close it; focus goes back to the row on close.
  > - 72dca66: Companies on phone did scroll sideways (243px, caused by a long company name). Fixed; now 0px.
  > - 87aa7fa: digest todo text and names were already escaped (1609439). Escaped the section heading too, and added tests.
  > Tests 2267 pass, tsc clean. Lint and build not run. Still open: the phone back gesture leaves the page instead of closing the pane (needs a decision).
- B-276 · WS175 · Marge can read what a company tracks and what it doesn't (0.5 day) · docs/IMPLEMENTATION_PLAN.md · done 30 Nov 2026
  > Marge's lead asked (optional): give each notTracked entry a short, stable note Marge can quote, e.g. "removed by an admin on <date>", so Marge can tell the person why a figure stayed in the text. Marge ignores unknown keys, so adding it is safe.
  >
  > Built 6319f8d (local, not pushed). metrics_list structured gains notTracked [{name, scope, reason, note}], sameAs [{name, metricId, metricName}], fundraisingRule. No new metricChecks action. No schema change. Tests 2309 pass, tsc clean, lint has no new warnings. Needs: git push, then tell Marge's lead it's live.
- B-274 · WS173 · Remember why a metric was removed (1 day) · docs/IMPLEMENTATION_PLAN.md · done 30 Nov 2026
  > Built by Alvin, local commits, not pushed:
  > - f156b52 WS173: new table metric_name_rules; trash icon on the admin Metrics tab opens a "Remove {name}?" dialog with three choices; "not a metric" and "same as" are remembered for the company; every removal and every hand-added metric is audited; Marge's "metric created" audit rows now carry the name.
  > - 5ee64a0 separate fix (approved by Joseph): founder Metrics "Add Value" now works (it posted to a route with no POST). Same content as the earlier d0177a3, which was undone and recommitted.
  >
  > 2287 tests and tsc pass. Lint and build not run. Shots: .visual/20261130-084256.
  >
  > Before pushing: Joseph must run prisma db push on prod (new table only). Then git push.
  >
  > Note: the "same as" hint ("Figures sent under this name go to that metric from now on") only becomes true when WS176 (B-277) teaches Marge's filing to read the SAME_AS rows.
- B-287 · Phone back swipe closes the side pane · done 30 Nov 2026
  > Built in commit bc2120a (not pushed). Phone: opening the pane adds one history entry, so back closes it; the pane's Back button and Esc go back too, leaving no extra entry. Desktop unchanged. Tests and tsc pass. Still needs a check on a real phone after the push.
- B-173 · Weekly memo funnel: "to sort this week" list from Marge Drop (4 d (build)) · done 3 Dec 2026
  > From Joseph, 2026-11-18, after a call with the team: decks collected all week in Marge Drop, sorted on the Tuesday call beside the memo board.
  >
  > Reframed by Joseph 2026-12-03: one Pipeline of every company the team is talking to, starting in Evaluating, discussed on Tuesdays, moved by hand.
  >
  > PLAN REVISION 3 (Felix, 2026-12-03): docs/PLAN-memo-funnel.md, commit 4536086 (local, not pushed); ROADMAP updated. Replaces rev 2 (aec88a8).
  >
  > Design: a pipeline entry is a team memo with no text in Evaluating (the Memo row is reused, no new table). Six nullable memo fields (one db push). Memos page renamed Pipeline, with Add company and light cards showing time in stage. Marge's drop_create adds dropped decks to Evaluating, or reports already_in_pipeline / in_portfolio. Drops from people not in Molly are accepted from the team channel. drop_withdraw is kept. memo_list gets a stage filter, replacing drop_list.
  >
  > Cards: B-279 WS180 fields + add action (1 d), B-280 WS181 Pipeline page (1.5 d), B-281 WS182 drop tools (1.25 d), B-282 WS183 memo_list filter (0.25 d).
  >
  > Open: Joseph's Q165 (owner of drops by people not in Molly), Q166 (re-dropped Later/Passed company), Q167 (rename to Pipeline). The plan's contract section goes to Marge's lead. Needs Joseph later: prod db push, MARGE_DROP_TOOLS, PIPELINE_DEFAULT_OWNER.
- B-277 · WS176 · "It's the same as …": map duplicate names (1 day) · docs/IMPLEMENTATION_PLAN.md · done 3 Dec 2026
  > Built, not pushed. 06722f0 (routing, forget route, Also called line, seed) + layout follow-up (H-919, commit pending). Figure move on "same as" was already built in WS173 (f156b52). Same-as wins over not-tracked and fundraising rules; metrics_list and the dry run unchanged in shape. Tests 2338 pass. Open: hint wording in the remove dialog is for Joseph.
- B-279 · WS180 · Pipeline fields on memos and one "add to pipeline" action (1 day) · docs/PLAN-memo-funnel.md · done 3 Dec 2026
  > Repurposed by plan revision 3 (2026-12-03): six nullable pipeline fields on memos (notes, deck link, decisionAt, addedVia, broughtByName, lastDroppedAt), the shared addToPipeline action with the duplicate/portfolio matching, decisionAt on every stage change, and a backfill script. Needs a prod db push. The old drop-table work is dropped; the drop_create agreements that still apply moved to B-281.
  >
  > Built and committed 4adac6f (not pushed). Before deploying: prod db push (6 nullable columns on memos + index on memos.decision). Later, optional: scripts/backfill-memo-decision-at.ts --write.
- B-280 · WS181 · The Pipeline page: rename, Add company, light cards (1.5 days) · docs/PLAN-memo-funnel.md · done 3 Dec 2026
  > Repurposed by plan revision 3 (2026-12-03): the Pipeline page. Rename Memos to Pipeline, Team tab by default, board cap 500, an "Add company" dialog, light cards (via, source, deck, notes, time in stage), the entry page hides empty sections before Writing memo, and an owner-only "Hand over" (Q168 A). Joseph's H-831 hint stays: on a drop-made entry in Writing memo with no text, "Created from a Marge Drop deck. Ask Marge in a DM to draft it."
  >
  > Built and committed eb14fd4 (not pushed). Screenshots checked: .visual/20261203-204345. Deploy only after B-279's prod db push.
- B-219 · When metrics are automatically pulled from updates, sometimes some of them are… (4.5 d) · done 3 Dec 2026
  > When metrics are automatically pulled from updates, sometimes some of them are not metrics that need to be tracked. I'd like for Marge and Molly to be able to intelligently know what metrics matter based on cleanups previously done on the metrics page of companies. Generally avoid things like amounts raised or investment commitments. Marge should be able to smartly pick actual startup metrics.
  >
  > ---
  > Plan written (Felix, 2026-11-30): Part 46 in docs/IMPLEMENTATION_PLAN.md, commit ebaf07b (local, not pushed). Workstreams WS173–WS177 = cards B-274..B-278 (~4.5 d). Six decisions for Joseph (Q147–Q152) and a proposal to agree with Marge's lead are in the plan. Not approved for build.
- B-229 · Investor Links and Team pages stick on the loading skeleton on a fresh load · done 3 Dec 2026
  > Fixed locally in f3762f8 (not pushed). /links and /team load on a fresh load and on refresh. /set-password reads the support address on the server, which removes the hydration error. Shots: .visual/20261123-160930. 2195 tests pass and typecheck is clean. Left over: /links still shows the skeleton forever if a user has no company at all.
- B-278 · WS177 · Portfolio-wide list in Settings, and a hint on old fundraising metrics (1 day) · docs/IMPLEMENTATION_PLAN.md · done 6 Dec 2026
  > Marge's lead corrected (2026-11-30): Marge does NOT keep metric names after a card finishes, so it can't name past deleted Marge-created metrics. Molly's metric deletes are hard deletes, so those names are gone too. Seed only from what Molly still has; "start fresh" (Q152) stands. Joseph is deciding on the Marge side whether Marge logs new metric names from now on. Marge is planning to accept not_tracked (MWS-36); keep MARGE_METRIC_FILTER off until Marge's lead confirms it's live.
  >
  > 2026-12-05 Alvin: built and committed locally in eddc5ac, not pushed. All 2446 tests pass; typecheck, lint and build are clean. H-1001 done; the screenshots are checked: filled list in .visual/20261205-134557, chip and fundraising dialog in .visual/20261205-134727. A 3-line screenshot-script tweak (scripts/visual/shoot.ts) is left uncommitted because amending the commit is a held command. Waiting on: the lead's review of the new wording, then a push. The sizing check from the plan (step 4, read-only production counts) was not run because the brief said no production queries.
- B-313 · WS184 · Ask before adding a company whose name is close to one already in the Pipeline (1.25 days) · docs/PLAN-memo-funnel.md · done 7 Dec 2026
  > Planned in 30acb94 (docs/PLAN-memo-funnel.md, addendum at the end). Built in 88ff04c (local, not pushed). No db push, no Vercel setting.
  >
  > Joseph answered Q169–Q172 "as recommended"; Q173 added: names that differ only in spaces, hyphens or accents count as the same name (exact match, no question). Answers table is in the plan.
  >
  > What it does: a drop with closeCheck: true, or any Add company, whose name is close to a shared Pipeline entry adds nothing and returns possible_match. Add company shows a note with an Open it link and keeps Add enabled. Exact matches behave as before (now also ignoring spaces, hyphens and accents).
  >
  > Tests: 2,495 pass (174 files). Typecheck, lint and build pass. Screenshots: .visual/20261206-224400 (memos-add-close).
  >
  > Open: Joseph to approve the dialog note wording (plan draft) and three placeholder error/warning sentences. Marge's lead to be sent the contract diff. An 11-item notSameAs gets the MCP SDK's error text, not an invalid_input code (decision for the lead and Marge's lead). Push needs Joseph.
- B-275 · WS174 · Molly skips figures that aren't startup metrics (1 day) · docs/IMPLEMENTATION_PLAN.md · done 7 Dec 2026
  > Agreed with Marge's lead (2026-11-30): a new metricChecks action "not_tracked" in the update_create dry run would break Marge today (closed list of actions; an unknown one fails the whole parse, so the update isn't filed). MARGE_METRIC_FILTER must stay OFF in production until Marge's lead says Marge accepts not_tracked. The extra metrics_list fields and metricsSkipped on apply are safe (Marge ignores unknown keys).
  >
  > 2026-11-30 update: Marge's lead confirmed Marge now accepts not_tracked (live). WS174 COMMITTED as 9d86b7b (H-848, Joseph ran it). Not pushed. Tests 2324/2324, tsc and lint clean. Switch MARGE_METRIC_FILTER: unset/off = today's behaviour; on = everyone; or a comma-separated list of Molly user emails = only for those people. Documented in SETUP.md item 6. metrics_list now gives reason "fundraising" to listed names that match the rule. Not built: "same as" lookup (WS176). Next: push, tell Marge's lead it's live, then Joseph sets the env to his own email to try it.
- B-281 · WS182 · Marge adds dropped decks: drop_create and drop_withdraw (1.25 days) · docs/PLAN-memo-funnel.md · done 7 Dec 2026
  > Built in 009234a (local, not pushed). drop_create and drop_withdraw are behind MARGE_DROP_TOOLS (off / admins / everyone). With it unset, Marge's tool list is unchanged. The contract for Marge's lead is src/lib/marge-tools/drop-contract.ts (imports only zod). The duplicate-check gap is fixed: a drop with a company id now also catches an unlinked hand-added entry with the same name. The card meta-line wrap is fixed in 5f0ecd5. Tests: 26 new; full suite 2,424 passing. Left: push (after part 1's db push), then Joseph sets PIPELINE_DEFAULT_OWNER and then MARGE_DROP_TOOLS in Vercel production and redeploys, once Marge's lead is ready.
- B-282 · WS183 · Marge finds companies by stage: memo_list and memo_get additions (0.25 day) · docs/PLAN-memo-funnel.md · done 7 Dec 2026
  > Built in 62af279 (local, not pushed). memo_list takes stage (evaluating / writing_memo / invested / later / passed) and stageSince (YYYY-MM-DD). memo_list and memo_get also return stage, stageSince, addedVia, broughtBy, notes (as labelled untrusted text), deckUrl and lastDroppedAt. Old callers get the same rows. It needs MARGE_MEMO_TOOLS=on, as today. Tests: 6 new. Left: push with the rest of the Pipeline build.
- B-345 · Bring all of Molly's docs up to date, and list what's genuinely still open (0.5 day) · done 7 Dec 2026
  > Joseph asked (2026-12-07): go across all the docs (ROADMAP.md, docs/*, README, SETUP.md etc.) and make sure they're up to date. Fix stale "planned / not built" statuses against the code and git history. End with one short list of what's genuinely still open, with a rough size each, so Joseph can pick the next card. Docs only, no product code.
  >
  > ---
  > Done by Felix in 86be0b2 (local, not pushed; 19 doc files). ROADMAP: one "Last updated: 2026-12-07" line, new "Open now" list near the top, Pipeline / Part 45 / Part 46 moved into Existing Features, stale lines annotated, old header lines trimmed into "Update history" at the end. IMPLEMENTATION_PLAN: status lines for Parts 29–46 annotated as shipped (F207). 15 design docs: stale "nothing built" lines annotated. SETUP: Part 45 switches added. README: features, design system, Marge switches, DFS defaults. No plan headings changed; sync_plan run (no card changes). Next free: WS185, F208, Q174.
- B-355 · Replace a real name, fund code and Slack channel names in the public docs with placeholders (0.25 day) · done 7 Dec 2026
  > Joseph said yes (2026-12-08). Felix found a real team member's first name and a real fund code in ROADMAP.md (~lines 181, 293, 320) and ~44 times in docs/IMPLEMENTATION_PLAN.md, plus internal Slack channel names in ROADMAP's Part 45 and Part 37 entries. Current docs only; git history rewrite is a separate decision, not part of this card.
  >
  > ---
  > Done by Felix in 452707d (local, not pushed; ROADMAP.md + docs/IMPLEMENTATION_PLAN.md only). 72 replacements: fund code → "Fund A" (41), team member's name → "a DFS team member" / "the team member" (23), Slack channels → "#team-channel" / "#test-channel" (6), the owner's personal email address (1), a quoted note from the real investment spreadsheet (1). Confidentiality hook ran and passed. Swept README, SETUP, all docs/ incl. BOARD.md: nothing else private found. Left on purpose: one product-feature name that matches public code names, not a fund label and common words the hook list also flags.
- B-354 · Three small fixes: update PDF in DFS colours, diligence invite for existing accounts, length cap on diligence answers (1.25 days) · done 7 Dec 2026
  > Joseph said yes (2026-12-08) to Felix's top pick from the Open now list: F76 (src/lib/pdf.ts off-brand), no diligence invite for founders who already have an account (src/app/api/companies/route.ts:170), F83 no length cap on diligence answers (src/app/api/companies/[id]/diligence/route.ts:121-126).
  >
  > Built by Alvin 2026-12-07, NOT pushed: 118580a (PDF colours), e737d10 (diligence invite for existing accounts), 3cd335f (10,000-character cap). 2509 tests pass, typecheck/lint (0 errors)/build pass.
  > Before push: Joseph approves the new sign-in email paragraph + "Sign In →" button (existing account with a password), and the new error "Each answer must be 10,000 characters or fewer."
  > Also decided by following the team-invite rules: a PENDING or REJECTED account named on a diligence intake is approved and sent a setup link.
  > Screenshot: .visual/20261207-070326 (founder diligence page, unchanged look). The PDF export and emails aren't covered by pnpm shoot.
- B-359 · Small follow-ups: escape PDF metric names, lower-case company-create email, right company on /diligence (0.5 day) · done 7 Dec 2026
  > Built by Alvin, not pushed. Commits: 6ebbf07 (PDF metric names/units escaped), 885999a (company-create founder email trimmed + lower-cased), 4f88632 (/diligence switches a multi-company founder to their member company that is in diligence). 2519 tests pass; typecheck, lint (no new warnings), build pass. No new wording, no schema/env change. Screenshot .visual/20261207-072045 (founder /diligence unchanged). Next: push, then live check.
- B-360 · Admin "Create update" drops the figures typed into the metric boxes (0.25 day) · done 7 Dec 2026
  > Found 2026-12-08. src/app/admin/companies/[id]/updates/new/page.tsx:102 sends `metricValues` (no date); POST /api/companies/[id]/updates (route.ts:75) reads only `metrics` with a date, so admin-entered figures are silently dropped. Founder page (src/app/updates/new/page.tsx:191-207) is correct. Joseph said fix it.
- B-361 · Molly reads figures from an update's text and offers them as metrics (plan) (4.25 d (build)) · done 7 Dec 2026
  > Joseph (2026-12-08): updates written directly in Molly keep figures only in the text; only Marge's email path turns figures into metrics. Joseph said yes to: suggest + confirm (writer ticks), founders and admins, admin "Find figures" button for existing updates, using Molly's existing Claude connection (small per-update cost, no new service). Same rules as Marge: name matching / same-as, metric filter (not tracked, fundraising). Felix plans first.
  >
  > ---
  > Plan written: Part 47 in docs/IMPLEMENTATION_PLAN.md, commit d95d949 (local, not pushed; ROADMAP Open now + next free numbers updated in the same commit). Workstreams WS185–WS188 → cards B-362..B-365. ~4.25 days (4 without the optional "Record as" select). No schema change, no db push. Rollout switch TEXT_FIGURES (off → admins → on) needs Joseph in Vercel at WS188.
  >
  > Cost: ~1–2 cents per read (Sonnet 5.5, low effort); ~$0.50–1 a month at 50 reads, ~$2–4 at 200; global cap 60 reads/hour.
  >
  > Open questions for Joseph: Q178 where an admin lands after Publish (rec: the update's page), Q179 which rows start ticked (rec: existing metrics ticked, new metrics not), Q180 figure already recorded this period (rec: keep it, as Marge), Q181 failure line for founders (rec: quiet line with Try again). Q174–Q177 recorded as answered.
  >
  > Findings F208–F213 (free-text period, box figures dated at save, edit drops second figure for a metric, "Source: Founder" on admin updates, no audit on web writes, Part 46 "no model in Molly" note). Builds after B-360 lands.
- B-362 · WS185 · Read figures from an update's text (1 day) · docs/IMPLEMENTATION_PLAN.md · done 7 Dec 2026
  > Built in 49e94d8 (not pushed). src/lib/text-figures.ts: Claude read of an update's text, figures kept only if their exact words are in the text, number re-derived by Molly. One change from the plan: no maxItems in the JSON schema (the API rejects it); the 20 cap is enforced in code.
- B-363 · WS186 · Same rules as Marge: preview and record (1.5 days) · docs/IMPLEMENTATION_PLAN.md · done 7 Dec 2026
  > Built in 3dc2273 (not pushed). Find and Record endpoints at /api/updates/[id]/figures(/record), same rules as Marge (evaluateMetrics), lock against double records, audits, TEXT_FIGURES switch (off when unset). No schema change.
- B-364 · WS187 · The confirm list: after Publish, and "Find figures" for admins (1.5 days) · docs/IMPLEMENTATION_PLAN.md · done 7 Dec 2026
  > Built in 3d7bcf1 (not pushed). Tick list on the update page after Publish; admin "Find figures" menu item; "Record as" select included. Screenshots: .visual/20261207-102158 (desktop + phone, list / reading / failed) and .visual/20261207-102458 (phone list, final). Admin lands on the update page after Publish only while the switch is on.
- B-365 · WS188 · Switch-on, live check and docs (0.25 day) · docs/IMPLEMENTATION_PLAN.md · done 7 Dec 2026
- B-370 · Delete a single metric figure (admin), and fix the period date not applying live (0.5 day) · done 8 Dec 2026
  > 2026-12-08 live check H-1247 for B-366 failed at step 4: an admin draft with period "2026-Q3" and figure 123 was dated today on the Metrics tab, not Sep 30 2026. Also Joseph: no way to delete one figure without deleting the whole metric. Joseph said yes to both, with B-368, as one batch.
  >
  > Alvin, built (not pushed): a3f8a61 (B-370) + b4008f7 (B-368). 2663 tests, typecheck, lint (no new), build pass.
  > - Cause (live db, H-1264): the test figure is stored at the browser's clock time (2026-12-07T20:02:03.356Z), saved 4.5 min after the B-366 push (19:57:35Z). Most likely the Create update page was loaded before the new deploy went live; the draft was opened later on the new deploy (so "DFS" showed). Date code is right (local repro stores Sep 30). Proof = fresh live check after this push.
  > - Leftover test figure cmxdp59su0002jn08g5a7ay9q (no update) can be deleted with the new bin.
  > - Also fixed: figure dates showed a day early west of UTC.
  > - Per-figure bin + confirm, admin-only DELETE route, audit ids only.
  > - B-368: an explicit empty figure list removes the update's figures; no field = untouched.
  > Screenshots: .visual/20261207-203033 (company-figure-bin__*, company-figure-delete__*).
  > Wording to approve: "Delete this figure" / "This cannot be undone." / "Delete figure".
- B-366 · Update fixes: edit keeps figures, period dates, right Source label, audit rows (1 day) · done 8 Dec 2026
  > Joseph said go (2026-12-08). From Part 47 findings F209–F212 in docs/IMPLEMENTATION_PLAN.md, plus PATCH figure checks.
  >
  > Built (not pushed): 4738736 (code + tests), 87f5c22 (plan: F209–F212 marked fixed). 2651 tests pass; typecheck, lint (no new warnings), build pass. No schema change, no new dependency, no env.
  > - Edit keeps every figure: one box per stored figure; two figures for one metric both survive (Marge can write them).
  > - Editing now refuses bad figures with the same messages as creating.
  > - Metric-box figures dated to the period's last day once the period is over (same rule as figures read from text); otherwise today.
  > - Source line says "DFS" for updates an admin wrote (label comments already use).
  > - Audit rows: UPDATE_CREATED, UPDATE_EDITED, UPDATE_PUBLISHED (ids, counts, flags only).
  > Screenshots: .visual/20261207-171835 (seed has no admin-written update, so the "DFS" case is covered by a test only).
  > Next: push, then a live check.
- B-368 · Editing an update: clearing every metric box doesn't remove the figures (0.25 day) · done 8 Dec 2026
  > Found by Alvin during B-366 (2026-12-08); Joseph said yes to a card. PATCH /api/updates/[id] ignores an empty figure list, so clearing all boxes in edit mode leaves the figures in place. See editSlots/figureChanges in src/lib/update-edit-rules.ts.
- B-387 · Housekeeping: drop the old single-owner columns on Team Board cards (WS118) (0.25 day) · done 8 Dec 2026
  > Code half committed as 48a6ab5 on claude/dfs-portfolio-platform-TZMWC (17 files, not pushed). Tests 2660 pass, typecheck OK, lint 0 errors, build OK.
  >
  > Next: 1) push 48a6ab5 → wait for Vercel Ready → 2) Joseph runs: bash ~/GitHub/duluth/.visual/drop-owner-columns.sh (asks for the prod database address, shows server + db name, type yes, saves CSV undo copy to ~/Documents, checks the change only drops ownerId/rawOwnerName, then prisma db push --accept-data-loss, prints DONE/FAILED) → 3) mark WS118 done in the plan.
  >
  > Kept: legacy single-owner request shapes (JC-MO-M) — they touch no column.
