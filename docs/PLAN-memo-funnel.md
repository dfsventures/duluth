# One Pipeline for every company the team is talking to (WS180–WS183, F198–F204, Q165–Q168, 2026-12-03; board B-173)

**Joseph approved the build on 2026-12-03.** Revision 3 (2026-12-03). Joseph reframed the idea: not a weekly memo funnel but one **pipeline** of every company the team is talking to (a chat, an intro, a deck in Marge Drop). Being on it commits nothing; the team talks it through at the Tuesday investment meeting; a company worth it moves to "Writing memo" and then follows the stages Molly already has.

Revision 2 (aec88a8) built a separate `MemoDrop` table, a "To sort" list with Pass / Later / Evaluate, a 7-day window, and `drop_list`. **All of that is dropped.** Revision 3 keeps the workstream keys WS180–WS183 (so board cards B-279..B-282 are repurposed, not duplicated) and adds findings F198–F204 and decisions Q165–Q168. Rev 2's Q160–Q163 were answered (H-808) and are not reused. Joseph answered Q165–Q168 on 2026-12-03 (recorded below). Next free after this plan: **WS184, F205, Q169**. Addendum 2026-12-06 (WS184, F205–F206, Q169–Q173, at the end of this file) uses those; next free after it: **WS185, F207, Q174**.

## Joseph's decisions this plan builds on (2026-12-03)

1. The pipeline starts at the existing **Evaluating** stage. No new stage.
2. **Anyone on the team** can add a company by hand. Every Marge Drop deck in the team channel lands in Evaluating automatically.
3. Drops from **non-admins** land too (rev 2's `not_molly_admin` refusal goes).
4. Companies **stay until someone moves them**. No window. Each card shows how long it has been in its stage.
5. Earlier decisions, re-checked:

| Earlier decision | Survives? |
|---|---|
| No Confirm per drop; `drop_create` uses the ordinary `write` tier (H-808 Q160 A) | **Yes**, unchanged. |
| `drop_withdraw` by `idempotencyKey`, only while untouched (H-831) | **Yes.** "Untouched" now means: still Evaluating and nobody has edited the entry (WS182.3). |
| Entries from a drop are owned by the dropper (H-808 Q161 A) | **Yes** when the dropper is a Molly admin. Other droppers: the configured default owner (`PIPELINE_DEFAULT_OWNER`), with "Brought by <name>" on the card (Q165, answered). |
| Shared with the team (H-808 Q161 A) | **Yes.** Every pipeline entry is shared with the team. |
| 7-day window (Q162 A) | **Moot** (decision 4). |
| Later stays filed (Q163 A) | **Survives as a fact of the board:** Later is a column; nothing moves by itself. |
| Hint "Created from a Marge Drop deck. Ask Marge in a DM to draft it." (H-831) | **Yes, moved:** shown on a drop-made entry once it is in Writing memo and still has no text (WS181.4). |
| `not_molly_admin` refusal | **Gone** (decision 3). |
| `drop_list` | **Gone**; Marge uses `memo_list` with a new stage filter (WS183). |

## The design in six lines

1. **A pipeline entry is a memo row** (same table, `Memo`) that is shared with the team and starts in Evaluating with no text. No new table.
2. Memos get six optional fields: short **notes**, a **deck link**, **when it entered its stage**, **how it was added**, **brought by** (for droppers not in Molly), and **last dropped**. One db push.
3. The **Memos page becomes "Pipeline"** (nav, title, back links; Q167, answered); the board is the pipeline. A new **Add company** button makes a light entry; each card shows source, who brought it, deck, notes and time in stage. The owner can hand any entry to a teammate from the card's ⋯ menu or the entry page. Memo sections appear on the entry's page from Writing memo on.
4. Marge's **`drop_create`** adds a dropped company to Evaluating, or tells Marge it is already in the pipeline or the portfolio. Never a duplicate.
5. **`drop_withdraw`** takes back an untouched drop. **`memo_list`** gains a stage filter so Marge can find companies that moved to Writing memo.
6. Nothing changes for founders, LPs or investor share links. No new service, no new cost line.

## What the code says today (verified at `ca7a427`, 2026-12-03)

| Question | Answer | Where |
|---|---|---|
| Stages | `IN_PROGRESS` "Evaluating", `MEMO` "Writing memo", `INVESTED`, `LATER`, `PASSED`; none = "Unsorted" column | `src/lib/memos.ts:30-39`; `src/lib/memo-board.ts:6-9` |
| Is the memo board already a stage board? | Yes: one column per stage, drag or menu moves, Undo, audited `MEMO_DECISION_CHANGED`, a 14-day idle nudge on Evaluating and Writing memo | `memo-board.ts:8-68`; `src/lib/memo-actions.ts:478-505` |
| Fields a memo already has that a pipeline card needs | company link or pending name, `source` (Notion's list), `introDate`, `websiteUrl`, `round`, `ask`, `tags`, `decision`, owner, `createdAt` | `prisma/schema.prisma:1167-1204`; `memos.ts:17-27` |
| Fields it lacks | notes, deck link, when the stage last changed, how it was added | same |
| Does a stage move record a time? | No. `setMemoDecision` keeps `updatedAt` on purpose (Q137) and there is no stage-time column. The details save also changes stage without one. | `memo-actions.ts:493-496`, `:353-357` |
| Who is "the team"? | Approved admins. Roles are only `FOUNDER` and `ADMIN`; a Google sign-in on the DFS domain creates an approved admin. No separate investment-team role exists. | `schema.prisma:12-15`; `src/lib/google-signin.ts:47-48`; `src/lib/org.ts:33-39` |
| Who can Marge act as? | An approved admin on the DFS domain; others get `unknown_user` ("Sign in to molly.dfs.vc with Google once"), `domain`, `not_admin` or `not_approved`, refused in the route before any tool runs | `src/lib/marge-auth.ts:79-91`; `src/app/api/mcp/marge/route.ts:26-32`, `:58-67` |
| Who sees and edits a memo? | Owner, or every admin once shared (TEAM). Visibility, share links, archive, company link: owner only. Marge's section, link and meta writes: owner only. | `memos.ts:375-383`; `src/lib/marge-tools/memos.ts` (owner checks) |
| How Molly creates memos | `createMemo`: private, no stage, owner = actor, all template sections empty. `importMemo` (Notion): TEAM, with a stage. | `memo-actions.ts:126-227`, `:243-327` |
| Duplicate-safe creation | `createKey` (unique) = sha256 of owner and key; a repeat returns the first | `memo-actions.ts:130-137`, `:212-219`; `schema.prisma:1188` |
| Company matching | `matchMemoCompany`: `confident` only for exactly one exact match (aliases and ledger rows folded in); `near` never links | `memos.ts:458-479` |
| Portfolio | a Molly `Company` with `stage` "ACTIVE", or a deal-ledger row (`PortfolioCompany`) with deals; "DILIGENCE" companies are not portfolio | `schema.prisma:101`, `:800-816`, `:909-923` |
| Investor share links | The public memo route selects memo fields by name (title, status, website, company, shared sections) | `src/app/share/m/[token]/route.ts:38-62` |
| Memo list | At most 200 rows over all stages, newest `updatedAt` first; default tab "Mine" | `memos.ts:48`; `src/app/api/admin/memos/route.ts:42-51`; `src/app/admin/memos/memos-client.tsx:47-68` |
| Marge's memo list | `memo_list` (DM only) filters scope, company, status, unlinked, query; no stage filter; returns the stage label | `marge-tools/memos.ts:270-314`; `marge-tools/tiers.ts:29-37` |
| Can Molly tell Marge anything? | No outbound calls; Marge pulls | grep `marge` in `src/` |

## Findings

Rev 2's findings, re-checked: **F190** (Marge Drop writes nothing to Molly) still true. **F191** (Marge writes only memos its requester owns) still true; it is why a drop is owned by the dropper. **F192** (dropper is always an admin) is replaced by F198. **F193** (Molly can't see a human Confirm) still true. **F194** (Molly never calls Marge) still true; WS183 serves it. **F195** (one Confirm per section) is moot: Marge's lead bundles the draft into one Confirm (agreed 2026-11-30). **F196** (Slack deck link opens only for channel members) still true for drop links. **F197** (Undo can't use archive) is moot: no Evaluate step.

### F198 — Molly has no "investment team" role; the team is the approved admins (INFO, drives Q165)
Roles are `FOUNDER | ADMIN` (`schema.prisma:12-15`); signing in with Google on the DFS domain creates an approved admin (`google-signin.ts:47-48`). So "a non-admin dropper" is either a DFS person who has never signed in to Molly (Marge already tells them to sign in once, `route.ts:27`), or a channel member outside the DFS domain (refused at `marge-auth.ts:80`). Neither has a Molly user, and `Memo.ownerId` is required (`schema.prisma:1175`), so their entries need a stand-in owner (Q165: the configured default owner) and their name stored as text.

### F199 — The memo board already is the pipeline (INFO, drives the reuse choice)
It has one column per stage, moves with Undo and audit, and the idle nudge (`memo-board.ts:8-68`, `memo-actions.ts:478-505`). Notion-imported memos already sit in its columns with their stages (`importMemo`, `:243-327`). A separate table would duplicate all of it and need a "promote" step that copies data into a memo.

### F200 — No record of when an entry entered its stage (MEDIUM for decision 4)
Board moves keep `updatedAt` on purpose (`memo-actions.ts:495`), the details save changes stage too (`:353-357`), and no column holds the time. "Time in stage" needs a new nullable `decisionAt`, set by every write that changes stage. Older memos can be backfilled from the audit log where a `MEMO_DECISION_CHANGED` row exists (`:499-503`); the rest show no time rather than a wrong one.

### F201 — The board shows at most 200 memos (LOW, grows with the pipeline)
`GET /api/admin/memos` takes 201 rows over all stages, newest first, and flags truncation (`route.ts:42-51`, `memos.ts:48`). A pipeline keeps every Passed company, so the board would start cutting off old cards within months. WS181 raises the cap for the board.

### F202 — The memo page defaults to "Mine" (LOW, UX)
`parseTab(…, "mine")` (`memos-client.tsx:68`). A pipeline entry added by a colleague would not be on the first screen. WS181 makes Team the default (JC-PL-D).

### F203 — Investor share links cannot show the new fields (INFO, good)
The public route names every field it reads (`share/m/[token]/route.ts:43-58`). Notes, deck link, brought by and stage time are not among them. A test pins this (WS180.6).

### F204 — "Molly never links by name" (agreed with Marge's lead, 2026-11-30) vs. refusing duplicates (INFO)
Refusing a duplicate needs a name match when Marge sends no id. Resolution: Molly uses names **only to refuse** (already in the pipeline, or in the portfolio), never to link a new entry. A new entry stays unlinked unless Marge passes an id; the memo page's existing "Acme is now in Molly. Link it?" suggestion handles the rest.

## Reuse the memo row or a new table? **Reuse the memo row.**

| | Reuse `Memo` (chosen) | New `PipelineEntry` table |
|---|---|---|
| Board, moves, Undo, audit, idle nudge, filters, company link and suggestion | already there | rebuild or join two tables on one board |
| Round, ask, source, intro date, website | already there | copy at "Writing memo" |
| Notion-imported memos | already on the board with their stage; become part of the pipeline for free | stay separate, or need a migration |
| Moving to Writing memo | a stage move, nothing copied | a "promote" step that creates a memo and links back |
| Marge | `memo_list` / `memo_get` / section writes work on entries at once (owner = dropper) | new read tools |
| Share links | unchanged; an entry with no text has nothing worth sharing, and share stays owner-only | n/a |
| `memo_create` (Marge's private drafts) | unchanged: private, no stage, the owner's "Unsorted" column as today | unchanged |
| Cost | six nullable columns; ~12 empty section rows plus revisions per entry (a few thousand rows a year) | one table plus a link column |

The cost of reuse is naming: internally it stays "memo"; the UI says "Pipeline" and "company". Judgment call JC-PL-A.

## Matching: when a drop or a hand-add does not create an entry

Given a company name and, optionally, a Molly company id or a deal-ledger id (Marge gets these from `company_match`):

1. **Target.** The id if given (a ledger row with a usable Company means that Company, JC-ML-B), else `matchMemoCompany(name, …).confident` (`memos.ts:464`). A `near` match never counts.
2. **Portfolio.** The target is a Company with stage "ACTIVE", or a ledger row with at least one deal → **`in_portfolio`**. Nothing is created. (A portfolio company's board deck dropped by mistake stops here.)
3. **Already in the pipeline.** A shared (TEAM), not archived memo, in any stage including Later and Passed, that is on the target (`memoForCompanyWhere` or `portfolioCompanyId`) or, with no target, whose normalised pending name or title equals the normalised name (`normalizeCompanyName`) → **`already_in_pipeline`** with its stage and id. Nothing is created and the stage does not change; `lastDroppedAt` is set for a drop, so the card shows "Dropped again <date>" (Q166, answered). Several matches: the most recently updated one. Private memos are never matched, so a private draft can't be revealed to a dropper; the team entry is created beside it.
4. Otherwise → **`created`**: a new entry, linked only if an id was given (F204). `near` names are listed in the dry run so the person can pass an id instead.

## Joseph's answers (2026-12-03)

**Q165 — Who owns a pipeline entry dropped by someone who isn't in Molly? → A.** One team member Joseph has named owns them; the card shows "Brought by <dropper's name>". In code and docs this person is only ever **the configured default owner**: the env `PIPELINE_DEFAULT_OWNER` (a Molly admin email, set by Joseph in Vercel). Their name is never written in the repo (it is public). Joseph also asked to be able to change the owner later: the owner of any entry, the default owner included, can hand it to another team member from the Pipeline card's ⋯ menu or from the entry page, not only from Memo details (WS181.5).

**Q166 — A deck arrives for a company already in Later or Passed → A.** It stays where it is, the card shows "Dropped again <date>", and Marge tells the dropper which stage it is in.

**Q167 — Rename the Memos page to "Pipeline" → A, yes.** The nav item, page title and back links say "Pipeline"; the web address stays `/admin/memos`, so bookmarks keep working; typing "memos" in the command palette still finds it. The memo page itself and its sections still say "memo".

**Q168 — Who may hand a pipeline card to someone else? → A, only its current owner.** Marge drafts only for an entry's owner (F191), so the owner decides to pass that on; the default owner can hand on every drop they receive. Option B (any team member, on any shared entry) was not chosen. JC-PL-J stands as written.

## Technical judgment calls (flagged, each with a cheap reversal)

- **JC-PL-A — reuse `Memo`, no new table.** See the table above. Reversal: expensive once built; this is the one to object to now.
- **JC-PL-B — entries get all template sections at creation, empty**, exactly as `createMemo` does. Simplest, and Marge's section writes work at once. Reversal: create sections on the move to Writing memo (`memo_update_section` would then need the sections to exist first).
- **JC-PL-C — the entry page hides empty sections before Writing memo.** In Evaluating, Later or Passed, the page shows the light card and a "Start the memo" link that reveals the sections; any memo whose sections already have text (Notion imports, current drafts) shows them as today. Reversal: one condition.
- **JC-PL-D — the page opens on the Team tab** instead of Mine (F202). `?tab=mine` still works. Reversal: one default.
- **JC-PL-E — board cap raised from 200 to 500** for the board view (F201), truncation notice kept. Reversal: one constant.
- **JC-PL-F — "source" stays Notion's list** (Cold Outreach, Founder Intro, …), optional. "Marge Drop" is not a source; it is how the entry was added (`addedVia`), shown as "via Marge Drop". Reversal: add a source value.
- **JC-PL-G — notes are plain text up to 1,000 characters**; a drop's summary (up to 600) becomes the notes. Shown as text, never markdown. Reversal: constants.
- **JC-PL-H — a hand-added deck link is any `https:` link; a dropped one must be a Slack link** (rev 2 JC-FN-C). Reversal: one function.
- **JC-PL-I — hand-adds follow the same matching and are refused with "Acme is already in the pipeline (Later). Open it."** Reversal: an "Add anyway" button.
- **JC-PL-J — hand over (change owner) is owner-only**, like the other owner actions (Q117-A); Joseph chose this (Q168 A). It matters because Marge drafts only for the owner (F191). Reversal (Q168 B): `transferMemoOwner` checks "approved admin and entry is TEAM" instead of "owner", and the menu item shows on every shared card.
- **JC-PL-K — drops from people not in Molly are accepted only from the team channel** (assertion context "team"); admins' drops work from anywhere, as board-card writes do. Keeps the relaxed path narrow. Reversal: drop the context check.
- **JC-PL-L — one switch, `MARGE_DROP_TOOLS` = off | admins | everyone.** "admins" turns on the tools for Molly admins only; "everyone" also accepts people not in Molly. Reversal: n/a.
- **JC-PL-M — the idle nudge is unchanged** (14 days in Evaluating or Writing memo). With time in stage on every card it may feel noisy; easy to drop Evaluating from `IDLE_STAGES` later.

## WS180 — Pipeline fields on memos and one "add to pipeline" action, ~1 day

**Goal.** Molly can make a pipeline entry, by hand or for Marge, with the matching rules above, and records when each memo entered its stage. Needs a db push (Joseph).

**WS180.1 `prisma/schema.prisma` (additive, all nullable).** In `model Memo`, after `ask`:
```prisma
  notes              String?   @db.Text // B-173 rev 3: plain text, up to 1,000 (JC-PL-G). Never on share links.
  deckUrl            String? // https link; Slack permalink when dropped (JC-PL-H). Never on share links.
  decisionAt         DateTime? // when `decision` last changed (F200); null = unknown
  addedVia           String? // "hand" | "marge_drop"; null = made before rev 3 or from the New memo form
  broughtByName      String? // dropper's display name when they are not a Molly user (Q165); never an email
  lastDroppedAt      DateTime? // a later drop matched this entry (Q166)
```
plus `@@index([decision])`. No back-relations, no data change.

**WS180.2 `src/lib/pipeline.ts` (new, pure).**
```ts
// B-173 rev 3 (WS180). The pipeline: rules shared by the Add company dialog, Marge's drop tools and the board. Pure.
import { MEMO_LIMITS, type MemoDecision, type Validated } from "@/lib/memos";

export const PIPELINE_STAGE = "IN_PROGRESS" as const; // decision 1: entries start in Evaluating
export const ADDED_VIA = ["hand", "marge_drop"] as const;
export const PIPELINE_LIMITS = { companyName: 200, notes: 1_000, dropSummary: 600, broughtByName: 100, url: MEMO_LIMITS.url, maxAgeDays: 365 } as const;
export const PIPELINE_ERRORS = {
  companyName: "A company name of 1-200 characters is required.",
  notes: "Notes are plain text, up to 1,000 characters.",
  deckUrl: "The deck link must start with https://.",
  slackDeckUrl: "The deck link must be a Slack link (https://…slack.com/…).",
  bothCompanies: "Give a company id or a deal-ledger id, not both.",
} as const;
export type PipelineOutcome =
  | { kind: "created" }
  | { kind: "already_in_pipeline"; memoId: string; stage: MemoDecision | null }
  | { kind: "in_portfolio"; company: { id: string; name: string } };
export function isSlackLink(raw: string): boolean { /* rev 2 JC-FN-C, unchanged */ }
export function cleanNotes(raw: unknown, max = PIPELINE_LIMITS.notes): Validated<string | null> { /* trim, strip control chars but \n, collapse blank runs */ }
/** "3 wk in Evaluating"; null when decisionAt is null. Uses boardTime's scale (memo-board.ts:71). */
export function timeInStage(decisionAt: string | null, now = new Date()): string | null { /* … */ }
```

**WS180.3 `src/lib/memo-actions.ts`.**
- Extract `sectionCreateData(sections, shareDefault, actorId, via)` from `createMemo` (`:182-206`); `createMemo`'s output stays byte-identical (existing tests).
- `setMemoDecision` (`:493-496`) and `updateMemoMeta` (`:353-357`, add `decision: true` to its select and set it only when the value changes) also write `decisionAt: new Date()`. `importMemo` sets `decisionAt: null` (unknown). `setMemoDecision` still keeps `updatedAt` (Q137).
- `META_KEYS` (`:332`) gains `notes` and `deckUrl` (validated with `cleanNotes` and `validateWebUrl`), so any team member edits them in Memo details.

**WS180.4 `src/lib/pipeline-actions.ts` (new).**
```ts
export async function findPipelineMatch(name: string, ids: { companyId?: string; ledgerId?: string }): Promise<{ outcome: PipelineOutcome; target: LinkTarget | null; near: string[] }> { /* "Matching" above */ }

/** Hand-add (route) and drop_create (Marge). Owner is `owner`; audit actor is `actor`. */
export async function addToPipeline(
  actor: Actor,
  owner: { id: string },
  input: { companyName: string; companyId?: string; ledgerId?: string; source?: MemoSource | null; notes?: string | null; deckUrl?: string | null;
           round?: string | null; ask?: string | null; addedVia: "hand" | "marge_drop"; broughtByName?: string | null; createKey?: string | null },
  opts: { dryRun: boolean; via?: Via }
): Promise<MemoResult<{ outcome: PipelineOutcome; memoId: string | null; duplicate: boolean; near: string[] }>>
```
Apply: repeat `createKey` → the first entry, `duplicate: true`. Else `findPipelineMatch`; `already_in_pipeline` from a drop sets `lastDroppedAt` with a plain `update` that **does not** bump `version` (a marker, not an edit); `in_portfolio` writes nothing. `created`: `db.memo.create` with `title = companyName`, link from the ids only, `companyNamePending` otherwise, `ownerId = owner.id`, `visibility: "TEAM"`, `decision: "IN_PROGRESS"`, `decisionAt: now`, `addedVia`, `draftedByMarge: !!via`, the template's empty sections (`sectionCreateData`, revisions edited by `owner.id`). Race on `createKey`: return the winner (as `createMemo` `:212-219`). Audit `PIPELINE_ADDED` `{ memoId, addedVia, linked, hasDeck, ...viaMeta(via) }` or `PIPELINE_MATCHED` `{ memoId|null, outcome }`; never names, notes or links (as `MEMO_CREATED`, `:221-225`).

**WS180.5 `scripts/backfill-memo-decision-at.ts` (new, dry run by default, `--write` for Joseph).** For each memo with a stage and `decisionAt` null: the newest `MEMO_DECISION_CHANGED` audit row for it whose `to` equals its current stage → that time. Prints counts only.

**WS180.6 tests.** `pipeline.test.ts`: limits, Slack host check, notes cleaning, `timeInStage`. `pipeline-actions.test.ts`: each outcome; private memos never match; Later/Passed match; a ledger row with deals is portfolio, without deals is not; a DILIGENCE company is not portfolio; `lastDroppedAt` does not bump `version`; repeat key → one entry; audit carries no text. `memo-actions.test.ts`: `decisionAt` set by board move and details save, not by a same-stage save; `createMemo` snapshot unchanged. Share route test: the select has none of the new fields (F203).

**Acceptance.**
- [ ] One db push adds six nullable columns and an index; existing memos, board and share links are unchanged.
- [ ] `addToPipeline` creates one shared Evaluating entry, or returns `already_in_pipeline` / `in_portfolio` and creates nothing.
- [ ] Every stage change records `decisionAt`; the backfill dry run prints counts and writes nothing without `--write`.

**UX impact.** None by itself. **Cost impact.** None: six columns on the existing Neon database. **Needs Joseph:** `bash .visual/db-push.sh` on production; later, the backfill with `--write`.

## WS181 — The Pipeline page: rename, Add company, light cards, ~1.5 days

**Goal.** On Tuesday the team opens Pipeline, sees every company by stage with how long it has been there, adds a company in a few seconds, and moves it to Writing memo when it is worth it.

**WS181.1 Rename (Q167 A).** `src/lib/admin-nav.ts:41`: label "Pipeline", keywords add "memos"; href and `goto: "m"` unchanged. `memos-client.tsx:325` page title and `:439` label; back links in `memo-dossier.tsx:171`, `new/new-memo-form.tsx:54`, `template/template-editor.tsx:74`; `memos-empty.tsx:25` eyebrow. Update `memo-page.test.ts:159`. Nosa checks every string.

**WS181.2 Defaults.** `parseTab(…, "team")` (JC-PL-D). Board view requests `cap=500` (JC-PL-E; the route reads it, clamps to 500, and keeps `X-Memos-Truncated`). `memoSummarySelect` (`src/lib/memo-route.ts:15-33`) adds `notes`, `deckUrl`, `decisionAt`, `addedVia`, `broughtByName`, `lastDroppedAt`, `source` (already), `createdAt` (already); `MemoRow` in `components/admin/memos/types.ts` to match.

**WS181.3 Add company.** Header primary button "Add company"; "New memo" moves into the header's ⋯ menu (still there, unchanged). A dialog (`src/components/admin/memos/add-company-dialog.tsx`, new): company (picker over `loadLinkTargets`, or free text), source (optional, `MEMO_SOURCES`), deck link (optional), notes (optional). As the name settles, it calls the dry run and shows "Acme is already in the pipeline (Later). Open it." or "Acme is in the portfolio." and disables Add (JC-PL-I). Route `POST /api/admin/memos/pipeline` (`requireAdmin`, `force-dynamic`, try/catch like `api/admin/memos/route.ts`) → `addToPipeline(user, user, { …, addedVia: "hand" }, { dryRun })`. Success: close, reload, `flashLanded(id)` in Evaluating.

**WS181.4 The light card** (`memo-board-card.tsx`), additive lines under the title:
```
Acme                                                  (AB)
via Marge Drop · Founder Intro · Deck ↗          3 wk in Evaluating
One-line notes, clamped…
Brought by Sam Example                  (only when broughtByName is set)
Dropped again 3 Dec                     (only when lastDroppedAt is after decisionAt)
```
- "Brought by" (Q165): a visible line "Brought by <broughtByName>" when set; the owner chip as today, its tooltip "Owner: <owner>". The line stays after a hand over.
- Deck ↗ opens in a new tab, `rel="noopener noreferrer"`; for Slack links the tooltip "Opens in Slack. Only members of the drop channel can open it." (F196).
- Time in stage from `timeInStage(decisionAt)`; nothing when null. Date added in the title's tooltip.
- Memos without the new fields render exactly as today.

**WS181.5 The entry page** (`memo-dossier.tsx`, `meta-sheet.tsx`).
- Top: the light card in full (source, via, brought by, deck, notes, added on, time in stage). Notes and deck link editable in Memo details by any team member.
- Sections: hidden when the stage is not Writing memo or later and no section has text; "Start the memo" reveals them (JC-PL-C).
- H-831 hint, moved: on an entry with `addedVia: "marge_drop"`, in Writing memo, with no section text: "Created from a Marge Drop deck. Ask Marge in a DM to draft it."
- **Hand over (Q165 follow-up).** One `transferMemoOwner(actor, id, { toUserId, expectedVersion })` in `memo-actions.ts`: owner-only (JC-PL-J, Q168), target must be an approved admin, bumps version, audits `MEMO_OWNER_CHANGED { memoId, from, to }` (ids only). Route `POST /api/admin/memos/[id]/owner` (`requireAdmin`, try/catch like its siblings). One dialog, `src/components/admin/memos/hand-over-dialog.tsx` (new): pick a teammate from approved admins, Save. It opens from **two places**, both shown only to the owner:
  - the entry page: a "Hand over…" item in the ⋯ menu (`memo-dossier.tsx:236-243`, beside "Archive memo", under `memo.canManage`), and the "Owned by <name>" line (`:199`) becomes a button for the owner that opens the same dialog;
  - the Pipeline board: a "Hand over…" item in the card's ⋯ menu (`memo-board-card.tsx:138-155`, after the "Move to" group, before "Open memo"), shown when `memo.owner.id === me` (`:43` already has `me`; `MemoRow` needs no new field for this). After Save the board reloads and the card's owner chip changes.
  This covers the default owner handing on any drop they receive. Memo details (`meta-sheet.tsx`) does not gain an owner field.

**WS181.6 Audit labels.** `ACTION_OVERRIDES` in `src/app/admin/audit/audit-table.tsx`: `PIPELINE_ADDED` "Added to pipeline", `PIPELINE_MATCHED` "Drop matched an existing company", `PIPELINE_WITHDRAWN` "Drop taken back", `MEMO_OWNER_CHANGED` "Memo handed over" (Nosa checks).

**WS181.7 `scripts/visual/setup.ts` and `shoot.ts`.** Seed placeholder entries (Acme by hand with notes; Example Labs via Marge Drop with a `https://example.slack.com/files/U000/F000/deck.pdf` link; Sample Co brought by a non-Molly name; Demo Ltd in Passed with "Dropped again"). Shoot keys `memos` (board) and `memos-add` (dialog open).

**Acceptance.**
- [ ] Nav and page say Pipeline; `/admin/memos` and old bookmarks work; the palette finds it by "memos".
- [ ] Add company makes an Evaluating card in one step; a duplicate or portfolio name is refused with a link.
- [ ] Cards show via, source, deck, notes and time in stage; old memos look exactly as before.
- [ ] An Evaluating entry's page shows the light card and no empty sections; a Notion memo with text looks as before.
- [ ] Hand over moves ownership from the card's ⋯ menu and from the entry page; only the owner sees it; the default owner can hand on a drop brought by someone not in Molly, and "Brought by" stays on the card.
- [ ] `npm run shoot -- --pages memos,memos-add --viewports desktop,wide,phone` checked side by side with the current shots.

**UX impact.** Visible and intended: the page is called Pipeline, opens on Team, has an Add company button, and cards gain small lines. Moves, Undo, List view, memo writing and share links work as before; founders, LPs and share-link readers see nothing new. **Cost impact.** None.

## WS182 — Marge adds dropped decks: drop_create and drop_withdraw, ~1.25 days

**Goal.** A deck dropped in the team channel lands in Evaluating, or Marge is told it is already in the pipeline or portfolio; a mistaken drop can be taken back while untouched.

**WS182.1 `src/lib/marge-tools/drop-contract.ts` (new; the contract file Marge's lead asked for).** `MARGE_DROP_FLAG = "MARGE_DROP_TOOLS"`, `DROP_TOOL_TIERS = { drop_create: "write", drop_withdraw: "write" }`, the input shapes and the refusal codes. **`tiers.ts`**: `MARGE_DROP_TOOLS`, `margeDropToolsMode(): "off" | "admins" | "everyone"`, `isDropToolName()`, mirroring `:44-53`. **`server.ts`**: `DROP_TOOL_DEFS`, the belt-and-braces refusal next to `:299-301`, the spread in `margeHandler` (`:356-361`). With the switch off, `tools/list` is exactly as today.

**WS182.2 People not in Molly (route).** `src/app/api/mcp/marge/route.ts:60-66`: when `resolvePrincipal` fails, the tool is `drop_create` or `drop_withdraw`, the mode is "everyone", `claims.ctx === "team"` (JC-PL-K), and the reason is `unknown_user`, `domain`, `not_admin` or `not_approved`, the call goes on as a **relayed** call: principal = the configured default owner (Q165; env `PIPELINE_DEFAULT_OWNER`, a Molly admin email, never written in the repo, re-checked as approved admin on every call; if unset or not an admin, refuse with code `no_pipeline_owner`), plus `relay: { emailHash }` on `MargeCall`. `runTool` rate-limits a relayed call on `relay:<emailHash>` (30 writes an hour) instead of the owner's bucket. Every other tool is refused exactly as today. `identity_conflict` is never relayed.

**WS182.3 `src/lib/marge-tools/drops.ts` (new).**
```ts
export const dropCreateInput = z.object({
  companyName: z.string().max(200).describe("the company, as written in the deck"),
  companyId: z.string().max(100).optional().describe("a Molly company id, only if Marge's own company record already holds one"),
  ledgerId: z.string().max(100).optional().describe("a deal-ledger id, only if Marge's own company record already holds one"),
  summary: z.string().max(2000).optional().describe("plain text, up to 600 characters; stored as the entry's notes"),
  round: z.string().optional().describe("up to 40 characters"),
  ask: z.string().optional().describe("up to 80 characters"),
  deckUrl: z.string().max(2000).optional().describe("the Slack permalink of the dropped file"),
  droppedByName: z.string().max(100).optional().describe("the dropper's display name; required when they are not in Molly"),
  idempotencyKey: z.string().describe("8-100 letters, digits, - or _; one per dropped file; reuse it when retrying"),
  dryRun: z.boolean().default(true),
});
export const dropWithdrawInput = z.object({ idempotencyKey: z.string(), dryRun: z.boolean().default(true) });
```
- `drop_create`: validate; `createKey = sha256("drop:" + (relay ? "relay:" + emailHash : principal.id) + ":" + key)`. Dry run returns a `MargePreview` ("Add to pipeline": company, linked or not, outcome, `near` names) and `structured: { outcome, memoId?, stage?, url?, company?, near }`. `stage` uses the same lower-case words as the `memo_list` filter (`evaluating | writing_memo | invested | later | passed`), never the stored `IN_PROGRESS`-style values. `url` is the absolute link to the entry (the app's base URL + `/memos/<id>`), on `created` (apply only) and `already_in_pipeline` (settled with Marge's lead 2026-12-03). company_match stays DM-only; drops run in the team channel, so Marge sends `companyId` / `ledgerId` only when its own records hold one, otherwise the name alone. Apply → `addToPipeline(actor = principal, owner = principal, { …, addedVia: "marge_drop", notes: summary, broughtByName: relay ? droppedByName : null, createKey }, { dryRun: false, via })`. Text by outcome: "Added Acme to the pipeline (Evaluating)." / "Acme is already in the pipeline (Later). Nothing added." / "Acme is a portfolio company. Nothing added." Never an email.
- `drop_withdraw`: finds the entry by the same `createKey`. Allowed only when it is untouched: not archived, still Evaluating, `version === 1`, every section `version === 1`, no share link. Then archive it (`archivedAt`), audit `PIPELINE_WITHDRAWN`. Refusal codes: `nothing_to_withdraw` (no entry for that key, including a matched drop), `touched`.
- Errors carry `structuredContent: { error: { code } }` next to the text (agreed 2026-11-30). Codes: `invalid_input`, `no_pipeline_owner`, `name_required` (relayed without `droppedByName`), `nothing_to_withdraw`, `touched`.

**WS182.4 tests** (`marge-drop-tools.test.ts`). Switch off / admins / everyone; relayed call only for the two tools, only from the team channel, only with an owner set; dry run writes nothing; apply needs the bound token (copy `marge-memo-tools.test.ts:918+`); each outcome; same key twice → one entry; withdraw refused after a stage move, a notes edit, a section save, a share link; a guard that `drops.ts` imports neither `createMemo`, `setMemoDecision` nor `setMemoVisibility`; no email in any text or `structured`.

**Acceptance.**
- [ ] With the switch off, Marge sees exactly today's tools; with "admins", a non-admin is refused as today.
- [ ] A drop by an admin makes an entry owned by them; by someone not in Molly, owned by the configured default owner with "Brought by <name>" shown.
- [ ] A drop for a company in Later or Passed leaves it there, sets "Dropped again", and the reply names the stage.
- [ ] A drop for a pipeline or portfolio company creates nothing and says so.
- [ ] Withdraw works only on an untouched entry and gives a stable code otherwise.

**UX impact.** None until the switch is on; then dropped decks appear in Evaluating. **Cost impact.** None. **Needs Joseph:** `MARGE_DROP_TOOLS` and `PIPELINE_DEFAULT_OWNER` in Vercel production, redeploy, after Marge's lead is ready.

## WS183 — Marge finds companies by stage: memo_list and memo_get additions, ~0.25 day

**Goal.** Marge can list, for example, the requester's entries that moved to Writing memo this week, and offer to draft them. Replaces rev 2's `drop_list`.

**`src/lib/marge-tools/memos.ts`.** `memoListInput` gains optional `stage` (`evaluating | writing_memo | invested | later | passed`) and `stageSince` (YYYY-MM-DD, compares `decisionAt`). `memoList` (`:270-314`) and `memo_get` add, additively, `stageSince` (ISO or null), `addedVia`, `broughtBy` (name), `notes` (in the labelled untrusted-text block, like sections), `deckUrl`, `lastDroppedAt`. Tier unchanged (DM only). Tests: each filter; old callers get the same rows; no email.

**Acceptance.** `memo_list { scope: "mine", stage: "writing_memo", stageSince }` returns those entries with ids. **UX impact.** None in Molly. **Cost impact.** None.

## Order and estimate

1. Q168 (who may hand a card on) is answered: owner only.
2. Send the contract section below to Marge's lead; agree it before WS182 ships.
3. WS180 → Joseph's db push → WS181 (usable on its own: hand-adds work without Marge) → WS182 → WS183 → Joseph sets the switch and the owner; Marge's lead turns on their side.

| WS | What | Estimate |
|---|---|---|
| WS180 | Pipeline fields on memos and the add action (db push) | 1 d |
| WS181 | The Pipeline page: rename, Add company, light cards | 1.5 d |
| WS182 | Marge's drop_create and drop_withdraw | 1.25 d |
| WS183 | memo_list / memo_get stage filter and fields | 0.25 d |
| | **Total** | **4 d** |

Six nullable columns (db push), one switch and one owner setting in Vercel, no new table, no new package, no new service, no new cost line.

## Joseph's question: "Does this mean Marge Drop is only for company docs now?"

No. Marge Drop still takes any document and keeps it in Marge's memory as today. Only a **pitch deck for a company that isn't already in the pipeline or the portfolio** adds that company to Evaluating. A portfolio company's board deck, a market report or a memo draft behaves exactly as today. Deciding "this is a pitch deck for a new company" is Marge's job (question 1 for Marge's lead below); Molly double-checks and refuses anything already in the pipeline or portfolio, so a wrong call can't create a duplicate or put a portfolio company back in Evaluating.

## Contract proposal for Marge's lead (send as is)

> Joseph reframed the funnel as one **Pipeline** in Molly: every company the team is talking to, starting in the existing Evaluating stage, discussed on Tuesdays, moved on by hand. Every Marge Drop deck from the team channel lands there automatically, including drops by people who aren't Molly admins. Both tools sit behind `MARGE_DROP_TOOLS`; shapes go in `src/lib/marge-tools/drop-contract.ts`. Nothing you call today changes.
>
> **What changed from revision 2**
> 1. No "to sort" list and no drop table. `drop_create` adds the company straight to the Pipeline in Evaluating, as a team memo with no text (owned by the dropper), or tells you it is already there.
> 2. New result `outcome`: `created` (with `memoId` and `url`), `already_in_pipeline` (with `memoId`, `stage` and `url`) or `in_portfolio` (with company). `stage` is one of the `memo_list` filter words below. Dry run and apply both return it. Matching: your `companyId` / `ledgerId` if your own records hold one (company_match stays DM-only), else one exact name match; Molly uses names only to refuse duplicates, never to link.
> 3. `not_molly_admin` is gone. Drops by people not in Molly are accepted **from the team channel only**; send their display name as new input `droppedByName` (up to 100). The entry is owned by a configured default owner (`PIPELINE_DEFAULT_OWNER`, a Molly admin Joseph sets) and the card shows "Brought by <droppedByName>". That owner can hand the entry on later; Marge drafts for whoever owns it then. New codes: `name_required`, `no_pipeline_owner`.
> 4. `drop_list` is gone. Use `memo_list` with new optional `stage` (`evaluating`, `writing_memo`, `invested`, `later`, `passed`) and `stageSince` (YYYY-MM-DD). `memo_list` and `memo_get` also return `stageSince`, `addedVia`, `broughtBy`, `notes`, `deckUrl`, `lastDroppedAt`.
> 5. `droppedAt` is no longer an input (nothing uses it now). `summary` (plain text, up to 600) becomes the entry's notes; your "From the deck: " prefix is fine.
> 6. `drop_withdraw { idempotencyKey }` stays: works only while the entry is untouched (still Evaluating, nobody has edited it). Codes: `nothing_to_withdraw`, `touched`.
> 7. Unchanged: `write` tier with no Confirm per drop; `idempotencyKey` = "drop-" plus the Slack file id; structured error codes next to the text; deck link must be a Slack link; no emails returned.
>
> **Questions for you**
> 1. How does Marge decide a dropped file is a pitch deck for a company not yet in the pipeline, as opposed to a portfolio company's board deck or any other document? Only those should call `drop_create`. Molly will still refuse portfolio and pipeline companies as a backstop.
> 2. Is the Slack display name the right `droppedByName`?
> 3. DM drops: we assume you don't call `drop_create` for them. Right?
> 4. Joseph decided that a deck for a company already in Later or Passed leaves it where it is (Molly marks it "Dropped again"), and that Marge tells the dropper which stage it is in, for example "Acme is in Later; raise it on Tuesday or move it in Molly". `already_in_pipeline` gives you `stage` for this. Can you add that reply?

---

# Addendum 2026-12-06 — Ask before adding a company whose name is close to one already in the Pipeline (WS184, F205–F206, Q169–Q172)

**What happened.** In a live test a deck for "Acme Protocol" was dropped in the team channel. Marge called `drop_create` with that name and no `companyId`. The Pipeline already had a card "Acme" in Later. Molly answered `created` and made a second card. Joseph agreed the direction: when a dropped or hand-added name is **close** to an existing Pipeline entry, Molly must not quietly create a second card; Marge asks the dropper whether it is the same company. The questions below (Q169–Q172) decide how; the workstream is written for the recommended answers.

## What the code says today (verified 2026-12-06 at `a22a325`)

- `findPipelineMatch` (`src/lib/pipeline-actions.ts:66-129`), step 3: an entry counts only when it is `visibility: "TEAM"`, `archivedAt: null` (`:95`) and its normalised `companyNamePending` or `title` **equals** the normalised dropped name (`byName`, `:97-102`). With an id, it also checks memos on that company (`:106-116`).
- `normalizeCompanyName` (`src/lib/portco-match.ts:98-109`) lower-cases, strips punctuation and drops one trailing legal suffix (`inc`, `ltd`, `co`, …, `:59-73`). "Protocol", "Labs", "AI" are not suffixes, so "acme protocol" ≠ "acme".
- `near` (`:69`) comes from `matchMemoCompany` (`src/lib/memos.ts:471-495`) over **Molly companies and deal-ledger rows only**, never over Pipeline entries. It is a `string[]` of company names, used as a dry-run warning in `drops.ts:118` and returned as `near` (`drop-contract.ts:168-169`).
- The Add company dialog disables Add whenever the dry run's outcome is not `created` (`add-company-dialog.tsx:72`, `:167`), and the route allowlists its inputs (`api/admin/memos/pipeline/route.ts:20-33`).
- `Memo.visibility` defaults to `"PRIVATE"` (`prisma/schema.prisma:1174`); only Pipeline adds set `"TEAM"` (`pipeline-actions.ts:246`). Memos made before the Pipeline, or with New memo, are private unless their owner shared them.

## Findings

### F205 — Nothing in Molly compares a new name with Pipeline entries loosely (HIGH for trust in the Pipeline)
The exact rule above is the only check against Pipeline entries, and `near` never looks at them. A drop named "Acme Protocol" therefore got no signal at all: not `already_in_pipeline`, and no `near` warning either. Any rename, added descriptor ("Labs", "AI", "Protocol") or spacing difference ("AcmePay" / "Acme Pay") makes a second card. ROADMAP's claim "never a duplicate" is false for these cases (annotated there).

### F206 — Private memos never match, and older memos are private by default (MEDIUM)
`findPipelineMatch` skips private memos on purpose ("Matching" step 3 above: a private draft must not be revealed to a dropper). Because `visibility` defaults to PRIVATE, a company someone wrote a memo on before the Pipeline existed is invisible to the duplicate check unless that memo was shared. The code alone can't tell whether the "Acme" card in the test was shared and differently named, or private; the fix below catches the shared case either way, and Q170 decides the private one.

## Questions for Joseph

**Q169 — What counts as "close"? Recommend A.**
- **A (recommended) — three rules.** Two names are close when, after the usual clean-up, (1) they are the same apart from common descriptor words ("Acme Protocol" vs "Acme", "Acme Labs" vs "Acme AI"); or (2) they are the same with spaces removed ("AcmePay" vs "Acme Pay"); or (3) they start with the same distinctive word ("Acme Protocol" vs "Acme Labs"). Common words never count as distinctive, so "Open Labs" and "Open Protocol" are not close. Catches renames and descriptors; now and then asks about two different companies that share a first word, which costs one reply.
- **B — rules 1 and 2 only.** Fewer questions, but "Acme Protocol" vs "Acme Labs" would still make a second card.
- **C — any shared distinctive word anywhere.** Catches more ("Project Acme"), asks noticeably more often.

**Q170 — Should private memos count? Recommend B.**
- **A — no, only shared entries (today's rule).** Nothing private is ever hinted at; older private memos stay invisible to the check (F206).
- **B (recommended) — your own private memos count, in the Add company dialog only.** When you add a company by hand, Molly also checks memos you own privately and says "You have a private memo on Acme. Open it." Only you see it, so nothing leaks. Drops never consider private memos: Marge answers in the team channel, and for drops by people not in Molly the owner is someone else.
- **C — anyone's private memo counts, without saying whose or what.** "There may be an unshared memo on this company." Catches the most, but tells people a private memo exists, which breaks the earlier rule.

**Q171 — What Marge does when a name is close, and when nobody answers. Recommend A.** Marge asks in the drop's thread, for example "Is this the same company as Acme (Later)?" Yes: nothing new is added; the existing card gets "Dropped again" and Marge names its stage, exactly as an exact match does today (Q166). No: Marge adds the company to Evaluating as usual.
- **A (recommended) — no answer, nothing added.** The deck stays in Marge's memory as any document does; the team can add it by hand later.
- **B — added anyway after a day without an answer.** Never loses a company, but brings back the duplicate this fixes.
Marge's exact wording, and who may answer (only the dropper, or anyone in the thread), are for Marge's lead to propose and need Joseph's OK on Marge's side.

**Q172 — The Add company dialog. Recommend A.**
- **A (recommended) — a note, Add stays on.** Under the name: "Is this Acme (Later)? Open it. If it's a different company, add it." Add stays enabled; adding after seeing the note means "different company". Exact matches still disable Add, as today.
- **B — Add stays off until you tick "It's a different company".** Harder to miss; one more click every time.
Nosa checks the wording before build.

## Joseph's answers (2026-12-06, "as recommended" to all)

| Q | Answer | What it means |
|---|---|---|
| Q169 | **A** | Close = the same apart from common words (Protocol, Labs, AI…), or the same distinctive first word. Common first words (Open, The, Smart…) never count. Rule 2 (no spaces) moved to exact matching by Q173. |
| Q170 | **B** (the recommended option; the brief called it "A" but described B) | Only the signed-in user's own private memos, and only in the Add company dialog. Drops never look at private memos. |
| Q171 | **A** | No answer from the dropper: nothing is added (Marge's side; Molly adds nothing on `possible_match`). |
| Q172 | **A** | A note under the name linking to the entry; Add stays enabled. Exact matches still disable Add. |
| Q173 | **A** (new, from a second live duplicate) | Names that differ only in spaces, hyphens/punctuation or accents are an **exact** match: `already_in_pipeline`, no question, no `closeCheck` needed ("Acme X" = "AcmeX" = "Acme-X"; accented = plain). Done with a comparison key (`companyNameKey` in `src/lib/pipeline.ts`: NFKD, combining marks stripped, lower case, only letters and digits kept) applied to `normalizeCompanyName`'s output in `findPipelineMatch`'s exact step. `normalizeCompanyName` itself is unchanged. |

Also agreed with Marge's lead (2026-12-06): `notSameAs` has a zod outer cap of 20 (`.max(20)`) and a Molly hard limit of 10: 11 to 20 ids reach `addToPipeline`, which answers `invalid_input` with `structuredContent.error.code` (over 20 the MCP layer refuses without that code); the createKey is checked before the close check, so a retry of a key that created an entry returns it and never lists it as a possible match; `sameAs`/`notSameAs` work for relayed droppers under the same relay rules and rate limit; without `closeCheck` nothing changes.

## Technical judgment calls (flagged, each with a cheap reversal)

- **JC-PL-N — Marge opts in with an input, not a switch.** `drop_create` returns the new outcome only when Marge sends `closeCheck: true`. Marge's lead has told us an unknown value in a closed list breaks Marge's parsing (as with the metric `not_tracked` action), so a Marge that hasn't upgraded keeps today's behaviour, and no Vercel setting or release ordering is needed. The hand-add route always checks. Reversal: once Marge always sends it, make it the default and ignore the field.
- **JC-PL-O — "different company" is the list of entries ruled out (`notSameAs`), not a blanket force flag.** If another close entry appears between question and answer, Molly asks again rather than creating past it. Exact matches can never be overridden. Reversal: a boolean `forceCreate`; one condition.
- **JC-PL-P — "same company" is `sameAs: memoId`**, and Molly treats the drop exactly as `already_in_pipeline` on that entry (marks "Dropped again", returns stage and url). The entry must be shared and not archived. Reversal: drop the field; Marge simply doesn't call again (the card then lacks "Dropped again").
- **JC-PL-Q — the common-word list lives in code** (`PIPELINE_COMMON_WORDS` in `src/lib/pipeline.ts`, about 50 words, with a test). Adding a word is one line.
- **JC-PL-R — at most 5 close entries are returned, newest first;** archived entries never count; Later and Passed do (as for exact matches).

## WS184 — Ask before adding a company whose name is close to one already in the Pipeline, ~1.25 days

**Goal.** A drop or hand-add whose name is close to a shared Pipeline entry (Q169) creates nothing until a person says it is a different company. Exact matches behave as today.

**Confirmed decisions.** Joseph's direction (2026-12-06): don't silently create; Marge asks the dropper. Everything else waits on Q169–Q172; the steps assume the recommended answers. Q166 stands (a "same company" answer marks "Dropped again"). F204 stands: names never link, they only refuse or ask.

**WS184.1 `src/lib/pipeline.ts` (pure).**
```ts
/** Q169 A. Descriptor words that never make two names "the same company" on their own (JC-PL-Q). */
export const PIPELINE_COMMON_WORDS = new Set([
  "the", "a", "an", "and", "of", "my", "go", "get", "open", "smart", "first", "one", "new", "true",
  "protocol", "labs", "lab", "ai", "app", "apps", "hq", "io", "tech", "technologies", "technology",
  "finance", "financial", "fintech", "capital", "pay", "payments", "money", "bank", "credit",
  "group", "holdings", "network", "networks", "systems", "solutions", "digital", "global", "health",
  "africa", "markets", "ventures", "studio", "platform", "data", "cloud",
]);
const distinctive = (w: string) => w.length >= 3 && !PIPELINE_COMMON_WORDS.has(w);

/** Close, not equal: Q169 A rules 1-3. Both inputs are already normalizeCompanyName'd. */
export function namesClose(a: string, b: string): boolean {
  if (!a || !b || a === b) return false;
  const A = a.split(" "), B = b.split(" ");
  if (A.join("") === B.join("")) return true; // 2. spacing — superseded by Q173: now an exact match (companyNameKey), never close
  const core = (ws: string[]) => ws.filter((w) => !PIPELINE_COMMON_WORDS.has(w)).join(" ");
  if (core(A) && core(A) === core(B)) return true; // 1. descriptors
  return distinctive(A[0]) && A[0] === B[0]; // 3. distinctive first word
}
```
`PipelineOutcome` gains `| { kind: "possible_match"; matches: PossibleMatch[] }` with `PossibleMatch = { memoId: string; name: string; stage: MemoDecision | null; private?: true }` (`private` is set only for the hand-add caller's own memos, Q170 B).

**WS184.2 `src/lib/pipeline-actions.ts`.**
- `findPipelineMatch(name, ids, opts?: { closeCheck?: boolean; notSameAs?: string[]; ownPrivateFor?: string })`. Refactor `byName` so one `findMany` over live TEAM memos (plus, when `ownPrivateFor` is set, `{ visibility: "PRIVATE", ownerId: ownPrivateFor, archivedAt: null }`) feeds both the exact test (unchanged, TEAM rows only) and the close test. Order: target → portfolio → exact → **close** → created.
- Close step, only when `opts.closeCheck` and nothing exact was found: rows where `namesClose(wanted, normalise(title))` or the same on `companyNamePending`, minus ids in `notSameAs`, newest first, capped at 5 → `{ kind: "possible_match", matches }`. With an id given, memos linked to other companies are still not matched by name (as `:112-115`).
- An own private memo whose name is **equal** is also returned as `possible_match` with `private: true`, never as `already_in_pipeline` (it isn't on the board).
- `PipelineInput` gains `closeCheck?: boolean`, `sameAs?: string | null`, `notSameAs?: string[]`. Validate in `addToPipeline`: ids up to 100 characters, `notSameAs` at most 10; `sameAs` must be a TEAM, unarchived memo (else 400 "That Pipeline entry isn't available."). With `sameAs`, skip matching: outcome `already_in_pipeline` on it, the same `lastDroppedAt` marker as `:218-224` (drops only), audit `PIPELINE_MATCHED` with `metadata.confirmedSame: true`.
- `possible_match` writes nothing on dry run or apply; apply logs `PIPELINE_MATCHED { outcome: "possible_match", count, addedVia }` (ids and counts only, never names, per the file header). A `created` that ruled out close entries adds `dismissedClose: notSameAs.length` to `PIPELINE_ADDED`.

**WS184.3 `src/lib/marge-tools/drop-contract.ts` — the contract change (needs Marge's lead's agreement before it ships; Marge mirrors this file word for word).**
```ts
export const DROP_OUTCOMES = ["created", "already_in_pipeline", "in_portfolio", "possible_match"] as const;

// dropCreateInput gains three optional fields (no defaults):
  closeCheck: z.boolean().optional().describe("true = when a close (not exact) name is already in the pipeline, return possible_match and add nothing"),
  sameAs: z.string().max(100).optional().describe("a memoId from possibleMatches that the dropper said is this company; treated as already_in_pipeline on it"),
  notSameAs: z.array(z.string().max(100)).max(20).optional().describe("memoIds from possibleMatches that the dropper said are a different company; up to 10"),

/** possible_match only. */
export interface DropPossibleMatch {
  memoId: string;
  /** The entry's name in Molly (a shared entry, so the team can already see it). */
  name: string;
  stage: PipelineStage | null;
  /** Absolute link to the entry in Molly. */
  url: string;
}
// DropCreateStructured gains:
  /** possible_match only: 1-5 shared entries with a close name, newest first. Nothing was added. */
  possibleMatches?: DropPossibleMatch[];

// DROP_SENTENCES gains:
  possibleMatch: (name: string, others: string) =>
    `${name} may already be in the pipeline as ${others}. Nothing added: ask the dropper if it's the same company.`,
  // `others` = "Acme (Later)" or "Acme (Later), Acme Labs (Evaluating)"
```
Unchanged: every existing field, outcome, code and sentence. `near` keeps its meaning (close **company** names in Molly, for linking) and is not reused: it holds names only, has no ids or stage, and does not stop a create. No new error code: a bad `sameAs` is `invalid_input`. Drops never return private memos. `possible_match` is returned only when `closeCheck` is true.

**WS184.4 `src/lib/marge-tools/drops.ts`.** Pass `closeCheck`, `sameAs`, `notSameAs` to `addToPipeline` (never `ownPrivateFor`). Map `possible_match` → `structured.possibleMatches` (stage via `stageWord`, url via `memoUrl`), text `DROP_SENTENCES.possibleMatch`; in the dry run, preview field "Result" with that text and a warning listing the entries. No top-level `memoId`/`url` for this outcome.

**WS184.5 Hand-add: route and dialog.**
- `api/admin/memos/pipeline/route.ts`: allowlist `notSameAs` (array of strings); always pass `closeCheck: true` and `ownPrivateFor: user.id` (Q170 B). `sameAs` is not a web input (the dialog links to the entry instead).
- `add-company-dialog.tsx`: `possible_match` no longer counts as `refused` (`:72`). Show the note under the name (Q172 A; Nosa's wording), one "Open it" link per entry (`/admin/memos/<id>`), "(private)" after your own private ones. Add stays enabled and sends `notSameAs: matches.map((m) => m.memoId)`. If the apply still answers `possible_match` (a new close entry appeared), show the new note and stay open, as `:92-94` does for exact matches.

**WS184.6 Tests.**
- `pipeline.test.ts`: a `namesClose` table. Close: "acme protocol"/"acme", "acme labs"/"acme ai", "acme protocol"/"acme labs". Not close: equal names, "acmepay"/"acme pay" (exact by Q173), "open labs"/"open protocol", "the acme"/"the example", "ai"/"ai labs", "acme"/"example acme" (Q169 A has no anywhere-rule).
- `pipeline-actions.test.ts`: exact still wins over close; close only with `closeCheck`; `notSameAs` covering every close entry → `created`, covering some → `possible_match` with the rest; archived and other people's private memos never returned; own private returned only with `ownPrivateFor`, marked `private`, never as `already_in_pipeline`; `sameAs` on a TEAM memo sets `lastDroppedAt` and keeps `updatedAt`; `sameAs` on a private or archived memo → 400; `possible_match` creates no memo; audit metadata has no names; cap 5, newest first.
- `marge-drop-tools.test.ts`: without `closeCheck`, "Acme Protocol" vs "Acme" still returns `created` (an old Marge is unchanged); with it, `possible_match` and `possibleMatches[0]` = `{ memoId, name: "Acme", stage: "later", url }`; the follow-up with `notSameAs` creates; with `sameAs` returns `already_in_pipeline`; never a private memo, relayed or not; no email in text or structured; the dry-run preview names the entries.
- `pipeline-page.test.tsx` (dialog): the note shows, Add stays enabled and sends `notSameAs`; an exact match still disables Add.
- Contract: a test pins `DROP_OUTCOMES` to the four words in this order, so Marge's mirror can be compared.

**Acceptance.**
- [ ] A drop "Acme Protocol" with `closeCheck: true` while "Acme" is in Later adds nothing and returns `possible_match` with Acme's stage and link.
- [ ] Marge's follow-up with `notSameAs: [that id]` adds "Acme Protocol" to Evaluating; with `sameAs: that id`, nothing is added and the Acme card shows "Dropped again".
- [ ] A drop without `closeCheck` behaves exactly as today.
- [ ] Exact matches, portfolio matches, withdraw and idempotent retries behave as today.
- [ ] Add company with "Acme Protocol" shows the note with an Open link, and Add still works; an exact name still disables Add.
- [ ] No private memo is ever named in a drop result; in the dialog, only the caller's own.
- [ ] `npm test`, tsc and lint pass; `npm run shoot -- --pages memos-add` shows the note (seed a close pair in `scripts/visual/setup.ts`: Acme in Later, type "Acme Protocol").

**Order relative to Marge's change.**
1. Joseph answers Q169–Q172.
2. Send the contract change (WS184.3) to Marge's lead; agree the shape and their reply wording (their wording needs Joseph's OK on Marge's side).
3. Molly ships WS184 (no db push, no setting). Because the outcome is opt-in, it can go live before Marge is ready; nothing changes for Marge until it sends `closeCheck: true`. The Add company dialog changes as soon as it ships.
4. Marge ships its side: send `closeCheck: true`, handle `possible_match`, ask in the thread, call again with `sameAs` or `notSameAs` under the same `idempotencyKey` (the first call created nothing, so the key is still free). Marge's lead should confirm the follow-up apply gets a write token for its new arguments the same way the first apply did.

**UX impact.** Founders, LPs and share-link readers: none. Admins: the Add company dialog shows a note for close names and still lets them add (Q172 A). Team channel: once Marge's side ships, a close-name drop gets one yes/no question instead of a silent second card. Exact matches, moves, withdraws and everything else are unchanged. **Cost impact.** None: no table, no column, no package, no service; one more in-memory comparison over the shared entries the check already loads.

**Effort.** ~1.25 days (pure rule and its tests 0.25, matching and follow-up 0.5, Marge tool and contract 0.25, dialog and screenshot 0.25). Marge's side is separate and theirs to estimate.
