# Weekly memo funnel: "To sort" beside the memo board (WS180–WS183, F190–F195, Q160–Q164, 2026-11-30; board B-173)

**Status: PLAN ONLY. Not approved for build.** Numbering note: Part 46 in `docs/IMPLEMENTATION_PLAN.md` was being written at the same time (WS173–WS177, F178–F184, Q147–Q152), so this plan starts at WS180 / F190 / Q160 and leaves the gap free for Part 46 to grow.

## In plain words (recommendation first)

**Recommendation: no new kind of record. A dropped deck is already a memo in Molly, sitting in the board's "Unsorted" column. Add a "To sort" list beside the memo board that shows the unsorted memos dropped in the last week, with three buttons each (Pass, Later, Evaluate) that move the memo to Passed, Later or Evaluating. Before that works for a team call, drops must be visible to the whole team, not just to the person who dropped them.**

1. **What a drop is today.** The only way a deck reaches Molly from Marge is Marge's `memo_create` tool. It makes a draft memo, owned by the person Marge is acting for, **private to them**, with no stage set. On the memo board that is the "Unsorted" column. There is no separate "drop" in Molly.
2. **The Tuesday view.** A "To sort" list, opened from a button on the Memos page and shown to the left of the board. One row per drop: company, who dropped it, when, round and ask, a Deck link. Three buttons per row, plus keys. A sorted row greys out in place with its new stage and an Undo, so the room can see what was decided and change its mind.
3. **Time window.** Last 7 days by default, with "2 weeks" and "All". Older unsorted drops are never hidden silently: a line at the bottom says "3 older drops still to sort · Show".
4. **Nobody sorts it.** Nothing happens automatically. It stays Unsorted on the board and comes back under "older" next week. No auto-reject.
5. **"Memo only on Evaluating".** The memo record already exists from the drop, so Evaluate in Molly just moves it to Evaluating. What can still wait until Evaluating is the *writing*: Marge's drop can be a short memo (deck summary, round, ask, deck link), and the full draft is written only for names moved to Evaluating. That is Marge's behaviour, so it is a question for Marge's lead (below).
6. **Blocker: drops are private.** On the call, the person sharing their screen sees only their own drops and memos already shared with the team; nobody can sort a colleague's private drop (`canEditMemo`). Recommended fix: Marge's drop creates the memo already shared with the team, shown in the preview the dropper confirms (decision Q160).

Cost: none. No new service, no new table in the recommended design. UX: additive; the board, list, memo page and share links are unchanged for anyone who doesn't open "To sort".

## What arrives from Marge today (verified at `HEAD`, 2026-11-30)

| Question | Answer from the Molly code | Where |
|---|---|---|
| Which tool can carry a deck into Molly? | Only `memo_create`. The other Marge writes are board cards, broadcast drafts, founder updates, metric values and companies (Part 45); none takes a deck for a prospect. Molly has no "drop" model, route or tool (grep for drop/deck intake in `src/` finds nothing). | `src/lib/marge-tools/server.ts:157-207` (memo tools), `:211-250` (portco tools) |
| How is it called? | DM only (`dm_write` tier), dry run by default: Marge shows a preview, the person confirms, then Molly writes. An `idempotencyKey` makes a retry return the same memo. | `tiers.ts:33`; `memos.ts:101-115`, `:456-498`; `memo-actions.ts:130-137` |
| What gets created? | A memo: `status` DRAFT, `visibility` PRIVATE, `ownerId` = the person Marge acts for, `draftedByMarge` true, `decision` null, sections as Marge sends them (at least one; validated), template version stamped. Audited `MEMO_CREATED` with `via: "marge"`. | `memo-actions.ts:126-227` (data at `:166-207`, audit `:221-225`) |
| Where does it show? | Board column "Unsorted" (decision null), the last column; only to its owner until they share it. | `src/lib/memo-board.ts:8-9`, `:22`; `src/lib/memos.ts:375-381` |
| Company name | `companyId` if the company is in Molly, else `companyNamePending` (free text, up to 200). Dry run suggests a match if the name looks like an existing company. | `memos.ts:101-104`, `:463-467` |
| Date | `createdAt` (set by Molly). `introDate` optional (YYYY-MM-DD). | `schema.prisma:1153`, `:1162` |
| Who sourced it | No such field. The owner is whoever Marge acts for (the Google account behind Marge's signed request). `source` is a channel list (Cold Outreach, VC Intro…), not a person. | `marge-auth.ts:81`; `memo-actions.ts:171`; `memos.ts:18-26` |
| Deck link | No file is stored in Molly for a memo (the Memo model has no documents). A deck can only arrive as a section citation `{ kind: "deck", url }`. | `schema.prisma:1139-1176`; `memos.ts:44`, `:68-73` |
| Round / ask | Optional free text, 40 / 80 characters, one line (B-176, live). Marge's side of filling them is being built by Marge's lead. | `memos.ts:64-65`, `:110-111` |
| Can Marge set the stage or share the memo? | No, by design. A guard test bans `setMemoVisibility` and `setMemoDecision` from Marge's tools. | `marge-memo-tools.test.ts:912`; `memos.ts:6-11` (header) |

**Not known from the Molly side:** whether Marge Drop actually calls `memo_create` for each deck, whether it waits for the dropper to confirm each preview, what it puts in the sections, and whether it attaches a deck citation with a link. Joseph says the connection "works", which on the Molly side can only mean a memo appeared. **Check before build (2 minutes, Joseph):** open Memos → Mine → Board. The deck he dropped should be a card in "Unsorted"; opening it should show "Drafted with Marge". If it is not there, the recommended design changes (see Q164).

## Findings

### F190 — Molly has no "drop"; a deck arrives only as a Marge memo (INFO)
`server.ts:157-207` is the only deal-flow write surface. The funnel is therefore a view over memos with no stage, not a new intake.

### F191 — Drops are private, so the team can't see or sort each other's on the call (HIGH for this flow)
`memoVisibleWhere` (`memos.ts:375-377`) shows a memo to its owner or, once shared, to every admin. `canEditMemo` (`:379-381`) lets others move it only when shared. `memo_create` always writes PRIVATE (`memo-actions.ts:166-181`; no visibility key) and Marge can never change visibility (`marge-memo-tools.test.ts:912`). On a shared screen, colleagues' drops are invisible. WS180 / Q160.

### F192 — "Who sourced it" is not recorded; the owner stands in for it (LOW)
`ownerId: actor.id` (`memo-actions.ts:171`). Right when the sourcer drops their own deck; wrong if someone drops on a colleague's behalf. Q161.

### F193 — A memo can't hold the deck file; only a link to it (INFO)
No documents relation on `Memo` (`schema.prisma:1139-1176`). The To-sort row shows the first `kind: "deck"` citation link. Where that link points (Marge, Drive, DocSend) is a question for Marge's lead.

### F194 — Molly can't tell Marge that a memo moved to Evaluating (INFO)
Marge only pulls from Molly through the MCP server; Molly makes no outbound calls to Marge (no Marge webhook or callback anywhere in `src/`). "Write the full memo when it reaches Evaluating" needs Marge to look (WS183) or a person to ask Marge.

### F195 — `memo_list` can't filter by stage or date (LOW)
`memoListInput` (`memos.ts:89-96`) has scope, company, status, unlinked, query, limit. Marge can't answer "what's still unsorted from this week" or find memos newly in Evaluating. WS183.

## Decisions for Joseph

**Q160 — How do drops become visible to the team for the call?**
- **A (recommended).** Marge's drop creates the memo already shared with the team. Molly adds one optional field to `memo_create`, `shareWithTeam: true`; the preview the dropper confirms says "Shared with the team". Still the owner's choice, made at confirm time. Small change, agreed with Marge's lead.
- B. The To-sort list shows every admin's unsorted Marge drops, private ones included (header facts only, no memo text), and any admin can sort them. Breaks the "private until shared" rule from the memo work (Q116/Q117) and needs a new permission path.
- C. No code: each person shares their drops by hand before Tuesday. Will be forgotten; the list looks empty on the call.

**Q161 — Who "sourced it"?**
- **A (recommended).** The person who dropped it (the memo owner). No change. The row says "Dropped by <name>".
- B. A separate "Sourced by" person on the memo (one new optional column; Marge passes a name that Molly matches to an admin). Only worth it if decks are often dropped on someone else's behalf.

**Q162 — Default time window?**
- **A (recommended).** Last 7 days, with 2 weeks and All one click away, and a line for older unsorted drops so none are hidden silently.
- B. "Since last Tuesday's call", so a deck dropped Tuesday afternoon after the call still counts for next week. Needs a team time zone setting; 7 days does the same job without one.

**Q163 — Which memos go in the list?**
- **A (recommended).** Every memo with no stage created in the window, whether Marge drafted it or someone made it by hand. A "Marge" marker shows which.
- B. Only Marge-drafted ones.

**Q164 — If the check shows drops do NOT create memos (Marge keeps them on its side):**
- **A (recommended).** Ask Marge's lead to call `memo_create` for each drop (short memo, shared with the team). The rest of this plan stands.
- B. A new lightweight "drop" record in Molly (new table and a new Marge tool `drop_create`), with the memo created only on Evaluate. About 2 more days, a new contract and a duplicate of most memo fields. Only if you want no memo record at all before Evaluating.

## Proposal for Marge's lead (send as is)

> Molly is planning a weekly "To sort" list beside the memo board for the Tuesday call. Each deck dropped in Marge Drop that week is listed and sorted live into Passed, Later or Evaluating. On Molly's side a drop is simply a memo with no stage. Questions first, then two small additions we propose.
>
> **Questions**
> 1. Does Marge Drop call `memo_create` once per deck today? Does the dropper confirm each preview in a DM, or is it batched?
> 2. What do you put in the sections at drop time: a full draft, or a short deck summary?
> 3. Do you send a citation `{ kind: "deck", url }`? Where does the URL point (Marge, Drive, DocSend), and can any DFS admin open it?
> 4. Is the person dropping always the person who sourced the company? If not, would you know who did?
> 5. Do you fill `round` and `ask` at drop time (the B-176 fields)?
> 6. Would you rather write the full memo only for names moved to Evaluating? If yes, would you pull that from Molly (proposal 2) or wait for someone to ask you?
>
> **Proposal 1 — share with the team on creation** (needed for the call; Joseph to approve). `memo_create` gets an optional `shareWithTeam: boolean` (absent = private, as today). When true, the dry-run preview shows "Visibility: Shared with the team" instead of "Private to you", and the memo is created shared. Only on create; there is still no tool to change visibility later. Same idempotency key rules.
>
> **Proposal 2 — find unsorted and newly evaluating memos** (optional). `memo_list` gets two optional filters: `stage: "unsorted" | "evaluating" | "writing_memo" | "invested" | "later" | "passed"` and `createdSince: "YYYY-MM-DD"`. Each row already returns `decision` (the stage label) and `draftedByMarge`; rows also gain `createdAt`. Marge still cannot set a stage; sorting stays a human action in Molly.
>
> Both are additive: anything you send today keeps working unchanged.

## Technical judgment calls (flagged, each with a cheap reversal)

- **JC-FN-A — no new table.** The list reads memos with `decision` null. Reversal: Q164 B if drops ever need to exist before a memo.
- **JC-FN-B — the deck link is the first `kind: "deck"` citation with a URL, across sections in order.** No new column. Reversal: add an optional `deckUrl` column later and prefer it.
- **JC-FN-C — rolling 7 days, no time zone.** Reversal: one constant.
- **JC-FN-D — sorting uses the existing stage move** (`setMemoDecision`, version-checked, audited `MEMO_DECISION_CHANGED`) with a new audit `source: "funnel"`, so the audit log tells funnel sorts from board drags. Reversal: drop the value; it falls back to "board".
- **JC-FN-E — button words "Pass", "Later", "Evaluate"**, landing in Passed, Later, Evaluating. Nosa checks them before build. Reversal: strings.
- **JC-FN-F — panel keys only when a To-sort row has focus:** `j`/`k` move, `p` Pass, `l` Later, `e` Evaluate, `z` undo the last sort. They don't clash: `e` is Team Board only, and `a`/`r`/`d` are pane-scoped elsewhere (`src/lib/shortcuts.ts:196-213`). The panel is a page region, not an Esc layer. Reversal: remove the handler.
- **JC-FN-G — sorted rows stay in the list, greyed, until reload**, with their new stage and an Undo link (the toast's Undo vanishes too fast on a live call). "Hide sorted" toggles them off. Reversal: filter them out.

## WS180 — Drops can be shared with the team when created, ~0.5 day

**Goal.** `memo_create` takes an optional `shareWithTeam`. Only if Q160 = A.

**WS180.1 `src/lib/marge-tools/memos.ts`.** In `memoCreateInput` (`:101-115`) add:
```ts
  shareWithTeam: z.boolean().optional().describe("true creates the memo shared with the team; omit for private to you"),
```
In `memoCreate`, after the `round`/`ask` lines (`:453-454`):
```ts
  if (input.shareWithTeam === true) body.visibility = "TEAM";
```
In the dry-run preview (`:461`, `:491`), replace the fixed private wording when shared:
```ts
const shared = input.shareWithTeam === true;
const warnings = [shared ? "Shared with the team as soon as it is created." : "Private to you until you share it in Molly."];
// …
{ label: "Visibility", after: shared ? "Shared with the team" : "Private to you" },
```
and the apply text (`:504-506`) the same way. Update the header comment (`:6-11`): visibility can be chosen once, at creation, by the owner's confirm; never changed by Marge.

**WS180.2 `src/lib/memo-actions.ts` `createMemo` (`:126-227`).** Accept `body.visibility === "TEAM"` only when `via` is set (Marge). The web create already calls `createMemo` without `via` (`src/app/api/admin/memos/route.ts:67-70`), so it keeps starting private; also strip `visibility` there next to `sections` and `idempotencyKey`, as belt and braces. In `data` (`:166`): `visibility: via && body.visibility === "TEAM" ? "TEAM" : "PRIVATE"`. Add `visibility` to the `MEMO_CREATED` audit metadata (`:224`). Do **not** import or call `setMemoVisibility`; the guard test at `marge-memo-tools.test.ts:912` must stay green.

**WS180.3 tests** (`src/lib/__tests__/marge-memo-tools.test.ts`): absent → PRIVATE and the preview reads exactly as before (snapshot unchanged); `true` → TEAM, preview "Shared with the team", other admins see it in `memo_list` scope team; `false` → PRIVATE; web POST with `visibility: "TEAM"` still creates PRIVATE. Update the contract text in the Part 40 section only by a pointer line to this plan (don't edit IMPLEMENTATION_PLAN while Part 46 is open; add the pointer in a later docs pass).

**Acceptance.** Existing Marge calls produce identical memos and previews. A `shareWithTeam: true` drop appears for every admin in Memos → Team → Unsorted, and any admin can move it.

**UX impact.** None for anyone until Marge sends the field; then team drops appear on the Team tab. **Cost impact.** None.

## WS181 — The To-sort data, ~0.5 day

**Goal.** One read route returning the rows the list needs, and the shared rules in one pure file.

**WS181.1 `src/lib/memo-funnel.ts` (new, pure, no DB).**
```ts
// B-173. The weekly "To sort" list: window, deck link, and the three sort targets. Pure.
import type { MemoDecision } from "@/lib/memos";
import { readCitations } from "@/lib/memos";

export const FUNNEL_WINDOWS = { week: 7, twoWeeks: 14, all: null } as const;
export type FunnelWindow = keyof typeof FUNNEL_WINDOWS;
export const FUNNEL_DEFAULT: FunnelWindow = "week";
export const FUNNEL_CAP = 100;
/** The three buttons, in order, and where each lands (JC-FN-E). */
export const FUNNEL_SORTS = [
  { key: "p", label: "Pass", to: "PASSED" },
  { key: "l", label: "Later", to: "LATER" },
  { key: "e", label: "Evaluate", to: "IN_PROGRESS" },
] as const satisfies readonly { key: string; label: string; to: MemoDecision }[];

export function windowStart(w: FunnelWindow, now = new Date()): Date | null {
  const days = FUNNEL_WINDOWS[w];
  return days === null ? null : new Date(now.getTime() - days * 86_400_000);
}
export function parseWindow(v: string | null): FunnelWindow {
  return v === "twoWeeks" || v === "all" ? v : FUNNEL_DEFAULT;
}
/** JC-FN-B: first deck citation with a URL, sections in position order. */
export function deckUrl(sections: readonly { citations: unknown }[]): string | null {
  for (const s of sections) for (const c of readCitations(s.citations)) if (c.kind === "deck" && c.url) return c.url;
  return null;
}
```

**WS181.2 `src/app/api/admin/memos/to-sort/route.ts` (new).** Same shape as `src/app/api/admin/memos/route.ts` (`requireAdmin`, try/catch, `force-dynamic`). `GET ?window=week|twoWeeks|all`:
```ts
const since = windowStart(parseWindow(sp.get("window")));
const base: Prisma.MemoWhereInput[] = [memoVisibleWhere(user!.id), { decision: null }];
const [rows, older] = await Promise.all([
  db.memo.findMany({
    where: { AND: [...base, ...(since ? [{ createdAt: { gte: since } }] : [])] },
    orderBy: { createdAt: "desc" },
    take: FUNNEL_CAP + 1,
    select: { ...memoSummarySelect, round: true, ask: true, sections: { orderBy: { position: "asc" }, select: { citations: true } } },
  }),
  since ? db.memo.count({ where: { AND: [...base, { createdAt: { lt: since } }] } }) : Promise.resolve(0),
]);
return NextResponse.json({
  rows: rows.slice(0, FUNNEL_CAP).map(({ sections, ...m }) => ({
    ...m, deckUrl: deckUrl(sections), companyRef: memoCompanyRef(m),
    canEdit: canEditMemo({ ownerId: m.owner.id, visibility: m.visibility }, user!.id),
  })),
  older, truncated: rows.length > FUNNEL_CAP,
});
```
Strip `owner.email` from the response (the list shows names only). Q163 B would add `{ draftedByMarge: true }` to `base`.

**WS181.3 `src/lib/memo-actions.ts:498`.** Accept the new audit source:
```ts
const source = body.source === "page" || body.source === "funnel" ? body.source : "board";
```
Update the route comment in `src/app/api/admin/memos/[id]/decision/route.ts:7`. If the Audit Log page renders the source anywhere, add "To sort" as its label.

**WS181.4 tests.** `memo-funnel.test.ts` (window edges, parse, deck pick: none, second section, citation without url). `memo-routes.test.ts`: only stage-less, visible memos; window respected; `older` count; another admin's private memo never listed; `source: "funnel"` audited.

**Acceptance.** Route returns only memos the viewer may see, with no stage, newest first, with deck link, round, ask, owner name and `older`.

**UX impact.** None (new route). **Cost impact.** None; two indexed-enough queries over a table of hundreds of rows. If it grows, an index on `(decision, createdAt)` is an additive follow-up.

## WS182 — The "To sort" list beside the memo board, ~1.25 days

**Goal.** On the Tuesday call, open Memos, press "To sort", and sort every new name in one click each while the board beside it updates.

**WS182.1 `src/app/admin/memos/memos-client.tsx`.**
- A button "To sort" with the count (from the route) in the tab row, next to the Board/List switch (`:341-360`). Board view only; in List view it switches to Board and opens.
- Open state in the URL, `?sort=1` (bookmarkable for Tuesdays), like `tab` (`:68`).
- Desktop (≥1280px): the board area becomes a two-part row: the list on the left, 360px, sticky, its own scroll; the board to its right keeps its horizontal scroll (`memo-board.tsx:136`). Below 1280px and on phone: the list sits above the board, full width.
- After a sort succeeds, call the board's existing `load()` (`:100-126`) so the card appears in its new column (the board's own rows depend on the Mine/Team tab, so the list can't reuse `move()` at `:186`, which only finds rows already on the board), then `flashLanded(id)` (`:180-184`) for the landing wash.

**WS182.2 `src/components/admin/memos/to-sort-list.tsx` (new).** Fetches `/api/admin/memos/to-sort?window=…`. Header: "To sort" + count, then a segmented control (the one-choice control from the page-types work) "7 days · 2 weeks · All". Each row:
```
Acme                                   [Pass] [Later] [Evaluate]
Dropped by <name> · Tue 25 Nov · Seed · $X  · Deck ↗ · Marge
```
- Title line: company label (`MemoCompanyLabel`, so "Not in Molly yet: Acme" reads as on the board), linking to the memo.
- Meta line: "Dropped by <owner name>" (or "Sourced by" if Q161 = B), the drop date (`boardTime` style for under 14 days, else "25 Nov"), round · ask when set, "Deck ↗" opening `deckUrl` in a new tab (`rel="noopener noreferrer"`), a small "Marge" marker when `draftedByMarge`.
- Buttons: `Button` size sm, outline; Evaluate primary. Disabled with a tooltip "Only the owner can sort this until it's shared with the team" when `!canEdit` (F191; rare once WS180 ships).
- Sorting: POST `/api/admin/memos/{id}/decision` with `{ decision, expectedVersion, source: "funnel" }`, optimistic. On success the row greys in place and shows "→ Evaluating · Undo". Undo posts the move back to null with `undo: true` (same as the board, `memos-client.tsx:206`). On 409, roll back and show the board's own conflict toast ("Someone else just updated … Reload", `memos-client.tsx:213-215`); on 403/404 show the error and refetch (`:216-218`). Also show the board's usual `toast.undo` (`:206`). Move the shared error handling into a small helper both call, rather than copying it.
- "Hide sorted" toggle at the bottom, off by default (JC-FN-G).
- Footer: "3 older drops still to sort · Show" when `older > 0` (switches the window to All). Nothing is ever auto-sorted or hidden without that line.
- Empty: "Nothing to sort from the last 7 days." (one-line EmptyState). Nosa checks every string.
- Keyboard (JC-FN-F): rows are a `role="list"`; the focused row takes `j`/`k`/↑/↓, `p`/`l`/`e`, `z` undoes the last sort, Enter opens the memo. Skip when focus is in an input or a menu, or a modifier is held (copy the guard in `memo-board-card.tsx:62-66`). Add the four lines to the shortcut sheet (`src/lib/shortcuts.ts:196-213`) as "To sort: …".
- Accessibility: each button's accessible name includes the company ("Pass Acme"); a polite live region announces "Acme moved to Evaluating".

**WS182.3 `scripts/visual/setup.ts` and `scripts/visual/shoot.ts`.** Seed three stage-less memos (placeholder names: Acme, Example Labs, Sample Co), one older than 7 days, one with a deck citation `https://example.com/deck.pdf`, one with round "Seed" and ask "$X". Add a shoot key `memos-sort` that opens `/admin/memos?sort=1`.

**Acceptance.**
- [ ] "To sort" opens beside the board on desktop and above it on phone; `?sort=1` reopens it.
- [ ] Only stage-less memos the viewer can see, from the chosen window, newest first; the older line counts the rest.
- [ ] Pass / Later / Evaluate move the memo to Passed / Later / Evaluating; the card lands in that board column; the audit row has `source: "funnel"`.
- [ ] Undo (row link, toast or `z`) puts it back in Unsorted and back in the list.
- [ ] Keyboard alone can sort a whole week.
- [ ] A private memo of someone else never appears; a team memo of someone else can be sorted.
- [ ] Board, List, memo page and share links look and behave exactly as before with the list closed (shots before and after, `npm run shoot -- --pages memos,memos-sort --viewports desktop,wide,phone`).

**UX impact.** Additive: one new button on the Memos page; closed by default; nothing else changes. **Cost impact.** None.

## WS183 — Marge can find unsorted and newly evaluating memos, ~0.25 day (optional)

**Goal.** Proposal 2: Marge can answer "what's still unsorted this week" and find memos moved to Evaluating that are still short, to offer the full draft.

**WS183.1 `src/lib/marge-tools/memos.ts`.** `memoListInput` (`:89-96`) gains:
```ts
  stage: z.enum(["unsorted", "evaluating", "writing_memo", "invested", "later", "passed"]).optional(),
  createdSince: z.string().optional().describe("YYYY-MM-DD"),
```
Map `unsorted` → `{ decision: null }`, the rest to `IN_PROGRESS`, `MEMO`, `INVESTED`, `LATER`, `PASSED`. A bad date is a `ToolError(MEMO_ERRORS.badDate)`. Rows gain `createdAt` (ISO) in `structured` (`:297-308`); the text line is unchanged unless `createdSince` was given (then add "created YYYY-MM-DD"). Add `createdAt: true` to `HEAD_SELECT` (`:168-184`).

**WS183.2 tests.** Each stage value, `createdSince` edges, bad date, existing calls unchanged (text snapshot).

**Acceptance.** Existing `memo_list` calls return identical text. **UX impact.** None in Molly. **Cost impact.** None.

## Order and estimate

1. Joseph's 2-minute check (a dropped deck is in Memos → Mine → Unsorted) and Q160–Q164.
2. Send the proposal to Marge's lead; agree Proposal 1 before WS180 ships.
3. WS181 → WS182 (can be built and used right away by sharing drops by hand) → WS180 once Marge's lead agrees → WS183 if wanted.

| WS | What | Estimate |
|---|---|---|
| WS180 | Drops shared with the team on creation | 0.5 d |
| WS181 | To-sort data route and rules | 0.5 d |
| WS182 | The To-sort list beside the board | 1.25 d |
| WS183 | Marge can list by stage and date (optional) | 0.25 d |
| | **Total** | **2.5 d** (2.25 without WS183) |

No database push (unless Q161 = B or Q164 = B), no new package, no new cost line.
