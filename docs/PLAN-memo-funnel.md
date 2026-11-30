# Weekly memo funnel: "To sort" beside the memo board (WS180–WS183, F190–F197, Q160–Q164, 2026-11-30; board B-173)

**Status: PLAN ONLY. Not approved for build.** Revision 2 (2026-11-30). Revision 1 (commit 7641286) assumed a Marge Drop deck already arrives in Molly as a memo. Marge's lead has since confirmed it does not, and Joseph chose option A: **a light "to sort" item in Molly per drop; Evaluate creates the memo.** Everything below replaces revision 1, including its findings and questions under the same numbers. Numbering note: Part 46 in `docs/IMPLEMENTATION_PLAN.md` holds WS173–WS177 / F178–F184 / Q147–Q152; this plan uses WS180 / F190 / Q160 onward. Next free after this plan: **WS184, F198, Q165**.

## The design in five lines

1. Each deck dropped in Marge Drop sends Molly one small **drop** record (new table `MemoDrop`): company, who dropped it, when, a short summary, round and ask if known, the Slack link to the deck.
2. Marge writes it with a new tool, `drop_create`: dry run then apply, idempotent on Marge's key, writes no memo text, sends nothing.
3. On the Tuesday call, a **To sort** list beside the memo board shows the week's drops; **Pass** and **Later** only file the drop away; **Evaluate** creates a memo in Molly (shared with the team, owned by the dropper, stage Evaluating) from the drop's facts. Undo for all three.
4. Marge finds drops moved to Evaluating with a new read tool, `drop_list`, and offers the dropper the full draft through the memo tools it already has. Molly never calls Marge.
5. Passed and Later decks never become memos. Admin-only, one new table (db push), no new service, nothing changes for founders, LPs or share links.

## What the code says today (verified at `HEAD`, 2026-11-30)

| Question | Answer | Where |
|---|---|---|
| Is there any drop or deck intake in Molly? | No. No model, route or Marge tool takes a deck for a prospect. Marge's lead confirms Marge Drop writes nothing to Molly. | `src/lib/marge-tools/server.ts:61-256` (every registered tool) |
| Who does Marge act as? | One approved Molly admin per call, from the signed assertion's Google id or email. Anyone else is refused. | `src/lib/marge-auth.ts:79-91` |
| What does the `write` tier enforce? | A dry run is a read. An apply needs `scope: "write"` and an `act` claim naming the tool and the hash of the exact arguments; the token is single-use and lives 60 seconds. **No context check**: allowed from a team channel. Board card writes use it. | `server.ts:302-308`; `marge-auth.ts:15-28`, `:45-55`, `:61-71`; `tiers.ts:3-23` |
| And `dm_write`? | The same, plus both the dry run and the apply must come from a DM. All memo writes use it. | `server.ts:302`; `tiers.ts:29-37` |
| Who may write a memo's sections through Marge? | Only the memo's owner. | `src/lib/marge-tools/memos.ts:525`, `:601`, `:638` |
| Who owns a memo Molly creates? | Always the person creating it; it starts PRIVATE with no stage. A precedent for a separate creator that sets TEAM: the Notion importer. | `src/lib/memo-actions.ts:126-227` (owner `:171`); `importMemo` `:243-272` |
| Who may see and move memos? | Owner, or every admin once TEAM. Archive, visibility and company link are owner-only. | `src/lib/memos.ts:375-383`; `memo-actions.ts:523-531` |
| Stage values | `IN_PROGRESS` (shown "Evaluating"), `MEMO`, `INVESTED`, `LATER`, `PASSED`; none = "Unsorted" column. Moves audited `MEMO_DECISION_CHANGED` with `source` "board" or "page". | `memos.ts:30-39`; `memo-board.ts:8-9`; `memo-actions.ts:478-505` |
| Company linking rules | A Molly company id, or a deal-ledger id (a ledger row with a usable Company links the Company), or a free-text pending name; never two. Dry runs suggest a confident match. | `memo-actions.ts:150-163`, `:854-857`, `:900-906`; `memos.ts:464` |
| Round / ask rules | One line, trimmed, 40 / 80 characters. | `memos.ts:306-311`, `:64-65` |
| Template | DB-backed; the default has 12 sections, `company-overview` second. | `src/lib/memo-template.ts:15-93` |
| Can Molly tell Marge anything? | No outbound calls to Marge anywhere in `src/`. Marge only pulls. | grep `marge` in `src/` (all inbound) |

## Findings

### F190 — Marge Drop writes nothing to Molly today (INFO)
Confirmed by Marge's lead and consistent with the tool list (`server.ts:61-256`): a drop only reaches Marge's own memory. The funnel needs a new intake. WS180.

### F191 — Marge can only fill a memo its requester owns, so Evaluate's memo must be owned by the dropper (MEDIUM for this flow)
`memo_update_section`, `memo_link_company` and `memo_update_meta` refuse anyone but the owner (`marge-tools/memos.ts:525`, `:601`, `:638`). On the call one person shares their screen and clicks Evaluate for everyone's drops; if the memo were theirs, Marge could not write the draft for the person who brought the deck. `createMemo` always owns as the actor (`memo-actions.ts:171`), so Evaluate needs its own create path (WS181), like `importMemo` (`:243-272`). Q161.

### F192 — The dropper is always a Molly admin, because Marge must act as one (INFO)
`resolvePrincipal` refuses anyone who isn't an approved admin (`marge-auth.ts:79-91`). `drop_create` runs as the dropper, so "match the email to a Molly user" is done by the existing sign-in check, and the drop stores a user id, not an email. A drop by someone not in Molly is refused; Marge should tell them. If non-Molly droppers ever matter, the reversal is additive: a nullable `dropperEmail` column and a nullable `dropperId`.

### F193 — Molly cannot see whether a person confirmed a write (INFO, drives Q160)
The `write` tier proves Marge bound the apply to the exact arguments (`server.ts:306`), not that a human pressed Confirm. "One Confirm card per write" is Marge's own rule. So a lower tier without a per-drop Confirm is a policy choice on Marge's side; Molly's guarantee stays the same.

### F194 — Molly can't tell Marge a drop moved to Evaluating (INFO)
No outbound calls (table above). Marge must look: `drop_list` (WS183).

### F195 — A full draft through Marge is one Confirm per section (LOW, for Marge's lead)
`memo_update_section` replaces one section per call (`marge-tools/memos.ts:514-593`); the default template has 12 sections (`memo-template.ts:15-93`). Filling a memo Molly created means up to 12 Confirms. Not changed by this plan; raised in the proposal to Marge's lead as an optional later tool.

### F196 — The deck link opens only for drop-channel members (INFO)
The deck URL is the Slack file permalink of the drop. Molly can't check who can open it and stores no file. The row says so in its tooltip (WS182). Molly accepts only `https://*.slack.com/` links for this field (JC-FN-C).

### F197 — Undoing Evaluate can't use the existing archive (LOW)
`archiveMemo` is owner-only (`memo-actions.ts:523-531`) and the person who clicked Evaluate is usually not the owner (F191). Undo needs a narrow funnel-only archive that works only on a memo nobody has touched since Evaluate created it (WS181).

## Decisions for Joseph

**Q160 — Does Marge need the dropper to confirm each drop?**
- **A (recommended).** No per-drop Confirm. `drop_create` uses the existing `write` tier (the one board cards use): it works from the drop channel, and Marge applies right after its own dry run. Molly still requires Marge's one-time, argument-bound write token for every apply (F193). Why: a drop writes no memo text, sends nothing, is visible only to admins, repeats safely, and is filed away with one click if wrong; a Confirm on every deck adds a step to every drop and makes the Tuesday list incomplete whenever someone skips it. Guardrails: short capped fields, the deck link must be a Slack link, a separate on/off switch (`MARGE_DROP_TOOLS`), the existing 30-writes-per-hour limit per person, and an audit row per drop.
- B. Same as memo writes (`dm_write`): Marge DMs the dropper a preview card per deck and writes only after Confirm. Safest; one extra step per drop.

**Q161 — The memo that Evaluate creates: who owns it, who sees it?**
- **A (recommended).** Shared with the team, owned by the person who dropped the deck. Everyone sees it in Evaluating on the board right away, and Marge can write the full draft for the dropper (F191). If the dropper is no longer an approved admin, the person who clicked Evaluate owns it.
- B. Private to the dropper. The person clicking Evaluate on the call would not see the memo they just created; the dropper shares it later.
- C. Shared, owned by whoever clicked Evaluate. Marge could not write the draft unless that person dropped the deck.

**Q162 — Default time window?**
- **A (recommended).** Last 7 days, with "2 weeks" and "All" one click away, and a line for older unsorted drops ("3 older drops still to sort · Show") so nothing hides silently.
- B. "Since last Tuesday's call". Needs a team time-zone setting; 7 days does the same job.

**Q163 — What happens to Later drops?**
- **A (recommended).** They stay filed. The To sort list has a small filter "To sort · Later · Passed", so a Later deck can be found and moved to Evaluate in any later week. Nothing comes back by itself.
- B. A Later drop returns to To sort after 4 weeks.

**Q164 — not used in this revision.** Revision 1's Q160–Q164 (share on create, sourcer field, window, which memos, fallback) are superseded by Joseph's choice of option A (2026-11-30). "Who sourced it" is answered by the data: Marge knows the dropper only, so the row says "Dropped by".

## Technical judgment calls (flagged, each with a cheap reversal)

- **JC-FN-A — one new table, `MemoDrop`, not a stub memo.** Joseph's option A. Reversal: n/a (product choice).
- **JC-FN-B — every admin sees every drop.** The deck was dropped in a team channel; drops have no private mode. Reversal: add `memoVisibleWhere`-style filtering on `dropperId`.
- **JC-FN-C — the deck URL must be `https:` on `slack.com` or a subdomain**, up to 2,000 characters. Stops arbitrary links being shown as "Deck". Reversal: widen the host list in one function.
- **JC-FN-D — summary is plain text, 1–600 characters, up to 3 lines**, control characters removed, shown as text (never HTML or markdown) in the list. On Evaluate it becomes the opening text of the memo's `company-overview` section (first section if the template has none) with a deck citation. Reversal: constants.
- **JC-FN-E — `droppedAt` comes from Marge (Slack upload time)**, must be within the last 365 days and not more than 5 minutes ahead; the window filters on it. Reversal: filter on `createdAt`.
- **JC-FN-F — no merge of repeat drops.** A second deck for the same company is a second row; the row notes "Also dropped 18 Nov" when an earlier drop has the same normalised name or link. Reversal: drop the note.
- **JC-FN-G — Evaluate always makes a new memo**, even when the company already has one (for example from a past Later); the row shows "Has a memo · Open" so the room can choose to move the old one on the board instead. Reversal: offer "use the existing memo" in a later pass.
- **JC-FN-H — the created memo is marked "Drafted with Marge"** (`draftedByMarge: true`), since its opening text is Marge's summary. Reversal: one boolean.
- **JC-FN-I — moving an Evaluating drop to Pass or Later is refused** ("Change it on the board"); the memo's stage is the source of truth after Evaluate. Undo first, or move the memo on the board. Reversal: allow it and leave the memo alone.
- **JC-FN-J — opening To sort switches the board to the Team tab**, so the memo Evaluate creates (TEAM, owned by the dropper) lands in view. Reversal: leave the tab.
- **JC-FN-K — `drop_list` is DM-only (`dm` tier)**, like `memo_list`: it shows pass decisions. Reversal: `team`.
- **JC-FN-L — button words "Pass", "Later", "Evaluate"**; Nosa checks every string before build. Reversal: strings.

## WS180 — Drops in Molly: the table and Marge's drop_create, ~1.25 days

**Goal.** Marge can file one drop per deck; Molly stores it, idempotently, with nothing else changed. Needs a db push (Joseph).

**WS180.1 `prisma/schema.prisma` (additive).** After `MemoSectionRevision`:
```prisma
// B-173 (WS180). A deck dropped in Marge Drop, waiting to be sorted on the Tuesday call.
// Admin-only; every admin sees every drop (JC-FN-B). Written by Marge's drop_create; sorted in Molly.
model MemoDrop {
  id                 String    @id @default(cuid())
  companyName        String // as written in the deck, 1-200 chars; kept even when linked
  companyId          String? // memo linking rules (JC-ML-B): at most one of companyId / portfolioCompanyId
  portfolioCompanyId String?
  dropperId          String // the Molly admin Marge acted for (F192)
  droppedAt          DateTime // Slack upload time (JC-FN-E)
  summary            String?   @db.Text // plain text, up to 600 (JC-FN-D)
  round              String? // validateMemoRound
  ask                String? // validateMemoAsk
  deckUrl            String? // Slack file permalink (JC-FN-C, F196)
  status             String    @default("UNSORTED") // "UNSORTED" | "PASSED" | "LATER" | "EVALUATING"
  sortedById         String?
  sortedAt           DateTime?
  memoId             String?   @unique // set by Evaluate; kept (archived memo) after an Undo
  dropKey            String    @unique // sha256(dropperId:idempotencyKey)
  version            Int       @default(1)
  createdAt          DateTime  @default(now())
  updatedAt          DateTime  @updatedAt

  company          Company?          @relation(fields: [companyId], references: [id], onDelete: SetNull)
  portfolioCompany PortfolioCompany? @relation(fields: [portfolioCompanyId], references: [id], onDelete: SetNull)
  dropper          User              @relation("DroppedDecks", fields: [dropperId], references: [id])
  sortedBy         User?             @relation("SortedDrops", fields: [sortedById], references: [id], onDelete: SetNull)
  memo             Memo?             @relation(fields: [memoId], references: [id], onDelete: SetNull)

  @@index([status, droppedAt])
  @@index([droppedAt])
  @@map("memo_drops")
}
```
Back-relations: `User.droppedDecks MemoDrop[] @relation("DroppedDecks")`, `User.sortedDrops MemoDrop[] @relation("SortedDrops")`, `Company.memoDrops MemoDrop[]`, `PortfolioCompany.memoDrops MemoDrop[]`, `Memo.drop MemoDrop?`. The `dropper` relation has no `onDelete`, like `Memo.owner` (`schema.prisma:1167`), so a user with drops can't be hard-deleted by accident (admins are never deleted by the setup queue).

**WS180.2 `src/lib/memo-drops.ts` (new, pure, no DB).**
```ts
// B-173 (WS180). Drop rules shared by Marge's drop_create, the routes and the To sort list. Pure.
import { MEMO_LIMITS, validateMemoAsk, validateMemoRound, validateIdempotencyKey, type Validated } from "@/lib/memos";

export const DROP_STATUSES = ["UNSORTED", "PASSED", "LATER", "EVALUATING"] as const;
export type DropStatus = (typeof DROP_STATUSES)[number];
export const DROP_STATUS_LABELS: Record<DropStatus, string> = { UNSORTED: "To sort", PASSED: "Passed", LATER: "Later", EVALUATING: "Evaluating" };
export const DROP_LIMITS = { companyName: 200, summary: 600, summaryLines: 3, url: MEMO_LIMITS.url, maxAgeDays: 365, futureSkewMs: 5 * 60_000 } as const;
export const DROP_ERRORS = {
  companyName: "A company name of 1-200 characters is required.",
  summary: "The summary is plain text, up to 600 characters on at most 3 lines.",
  deckUrl: "The deck link must be a Slack link (https://…slack.com/…).",
  droppedAt: "droppedAt must be an ISO time within the last year.",
  bothCompanies: "Give a company id or a deal-ledger id, not both.",
} as const;

/** JC-FN-C */
export function isSlackLink(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && (u.hostname === "slack.com" || u.hostname.endsWith(".slack.com")) && raw.length <= DROP_LIMITS.url;
  } catch { return false; }
}
/** JC-FN-D: trimmed, control characters other than \n removed, runs of blank lines collapsed. */
export function cleanSummary(raw: unknown): Validated<string | null> { /* … */ }
export function validateDroppedAt(raw: unknown, now = new Date()): Validated<Date> { /* … */ }
export interface DropValue { companyName: string; companyId?: string; ledgerId?: string; droppedAt: Date; summary: string | null; round: string | null; ask: string | null; deckUrl: string | null; key: string }
/** Hand-written allowlist, like validateMemoMeta. */
export function validateDrop(raw: Record<string, unknown>, now = new Date()): Validated<DropValue> { /* uses validateMemoRound/Ask/IdempotencyKey */ }
```

**WS180.3 `src/lib/memo-drop-actions.ts` (new) — `createDrop`.** Same shape as `createMemo` (`memo-actions.ts:126-227`):
```ts
export async function createDrop(actor: Actor, v: DropValue, via: Via): Promise<MemoResult<{ id: string; duplicate: boolean }>> {
  const dropKey = sha256Hex(`${actor.id}:${v.key}`);
  const existing = await db.memoDrop.findUnique({ where: { dropKey }, select: { id: true } });
  if (existing) return { ok: true, value: { id: existing.id, duplicate: true } };
  // Company: the memo rules. A ledger row with a usable Company links the Company (JC-ML-B).
  let companyId: string | null = null, portfolioCompanyId: string | null = null;
  if (v.companyId) { if (!(await loadCompany(v.companyId))) return fail(400, MEMO_MESSAGES.noCompany); companyId = v.companyId; }
  else if (v.ledgerId) {
    const row = await loadPortfolioCompany(v.ledgerId);
    if (!row) return fail(400, MEMO_MESSAGES.noCompany);
    if (row.companyId && (await loadCompany(row.companyId))) companyId = row.companyId; else portfolioCompanyId = row.id;
  }
  // create; on P2002 for dropKey return the winner as duplicate (createMemo :213-218)
  await logAdminAction(actor, "DROP_CREATED", { targetType: "MemoDrop", targetId: drop.id,
    metadata: { dropId: drop.id, linked: !!(companyId || portfolioCompanyId), hasDeck: !!v.deckUrl, ...viaMeta(via) } });
}
```
No company name, summary or link in the audit metadata (the audit log shows ids and flags only, as `MEMO_CREATED` does at `memo-actions.ts:224`). Molly does not auto-link by name here: an unlinked drop keeps its name, and Evaluate's memo gets the existing "Acme is now in Molly. Link it?" suggestion (`suggestCompany`, `memo-actions.ts:900-906`).

**WS180.4 `src/lib/marge-tools/drop-contract.ts` (new)**, like `portco-contract.ts`: `MARGE_DROP_FLAG = "MARGE_DROP_TOOLS"`, `DROP_TOOL_TIERS = { drop_create: "write" /* Q160 A; "dm_write" if B */, drop_list: "dm" }`. **`tiers.ts`**: `MARGE_DROP_TOOLS = DROP_TOOL_TIERS satisfies Record<string, Tier>`, `margeDropToolsEnabled()`, `isDropToolName()`, mirroring `:44-57`. **`server.ts`**: `DROP_TOOL_DEFS`, the belt-and-braces refusal in `runTool` next to `:299-301`, and the spread in `margeHandler` (`:356-361`). `MARGE_TOOLS`, `MARGE_MEMO_TOOLS` and their tests are untouched; with the flag off, `tools/list` is exactly as today.

**WS180.5 `src/lib/marge-tools/drops.ts` (new) — `drop_create`.**
```ts
export const dropCreateInput = z.object({
  companyName: z.string().max(200).describe("the company, as written in the deck"),
  companyId: z.string().max(100).optional().describe("a Molly company id, if company_match found one"),
  ledgerId: z.string().max(100).optional().describe("a deal-ledger id, if company_match found one"),
  droppedAt: z.string().max(40).describe("ISO 8601 time the deck was dropped"),
  summary: z.string().max(2000).optional().describe("plain text, up to 600 characters, at most 3 lines"),
  round: z.string().optional().describe("the round, as written in the deck, up to 40 characters"),
  ask: z.string().optional().describe("the ask, as written in the deck, up to 80 characters"),
  deckUrl: z.string().max(2000).optional().describe("the Slack permalink of the dropped file"),
  idempotencyKey: z.string().describe("8-100 letters, digits, - or _; one per dropped file; reuse it when retrying"),
  dryRun: z.boolean().default(true),
});
```
Plan (reads only) → `validateDrop`; resolve the company name for the preview; dry run returns a `MargePreview` ("File deck to sort": Company, Round/Ask only when given, Summary length, Deck "Slack link" or "none", Dropped by "you", Dropped at) with warnings "Already filed on <date>." (same key) and "Acme looks like it is already in Molly; pass its id to link it." (`suggestCompany`). Apply → `createDrop(p, value, requireVia(opts))`; text "Filed Acme to sort on the memo board." plus the list URL `/admin/memos?sort=1`; `structured: { dropId, duplicate, url }`. Never returns an email.

**WS180.6 tests.** `memo-drops.test.ts`: every limit edge, Slack host check (`https://acme.slack.com/files/…` ok; `http:`, `slack.com.example.com`, `example.com` refused), summary cleaning, `droppedAt` edges. `marge-drop-tools.test.ts`: flag off = not listed and refused; dry run writes nothing; apply needs the bound token (copy the route-level tests at `marge-memo-tools.test.ts:918+`); same key twice = one row, `duplicate: true`; ledger id with a usable Company links the Company; unknown id refused; audit has no names or text; a module guard that `drops.ts` imports none of `createMemo`, `setMemoDecision`, `setMemoVisibility`, `sortDrop` (like `marge-memo-tools.test.ts:907-915`).

**Acceptance.**
- [ ] With `MARGE_DROP_TOOLS` unset, Marge sees exactly the tools it sees today.
- [ ] A dry run changes nothing; an apply with Marge's bound token files one drop; a retry with the same key files nothing new.
- [ ] Bad link, long summary, two company ids, a date in the future: refused with the sentences above.

**UX impact.** None until the flag is on and Marge calls the tool; drops are only visible in WS182. **Cost impact.** None: one small table on the existing Neon database. **Needs Joseph:** `npx prisma db push` on production, then `MARGE_DROP_TOOLS=on` in Vercel production and a redeploy, after Marge's lead is ready.

## WS181 — Sorting drops: Pass, Later, Evaluate and Undo, ~1 day

**Goal.** One server action sorts a drop; Evaluate creates the memo from the drop's facts; Undo reverses any of them safely; everything audited.

**WS181.1 `src/lib/memo-drop-actions.ts` — `sortDrop(actor, id, body)`.** Body `{ to: "PASSED" | "LATER" | "EVALUATING" | "UNSORTED", expectedVersion, undo?: true }`. Any approved admin (route uses `requireAdmin`).
- Version-checked like `setMemoDecision` (`memo-actions.ts:486-497`): `updateMany({ where: { id, version: expectedVersion } })`, 409 on a miss with `MEMO_MESSAGES.staleMemo`-style wording ("This drop changed since you loaded it. Reload and try again.").
- `UNSORTED ⇄ PASSED ⇄ LATER`: status only; `sortedById`/`sortedAt` set (cleared on UNSORTED).
- `→ EVALUATING`: in one `db.$transaction`: if `drop.memoId` points at a memo archived by an earlier Undo and still untouched, un-archive it (`archivedAt: null`); otherwise `createMemoFromDrop`. Then set status, `memoId`, sorter, time.
- `EVALUATING → UNSORTED` (Undo): allowed only while the memo is untouched: memo `version === 1`, `decision === "IN_PROGRESS"`, every section `version === 1`. Then archive it (`archivedAt: now`) in the same transaction and keep `memoId` so a re-Evaluate brings it back (no second memo). Otherwise 409: "Work has started on this memo. Change it on the board instead." (F197).
- `EVALUATING → PASSED | LATER`: 400, "This drop has a memo now. Change its stage on the board." (JC-FN-I).

**WS181.2 `createMemoFromDrop(tx, actor, drop)`** in the same file, modelled on `importMemo` (`memo-actions.ts:243-272`), the second creator that sets TEAM:
```ts
const owner = (await isApprovedAdmin(tx, drop.dropperId)) ? drop.dropperId : actor.id; // Q161 A
const template = await currentTemplate();
const sections = template.sections.map((s) => ({ key: s.key, title: s.title, markdown: "", citations: [] as MemoCitation[] }));
const target = sections.find((s) => s.key === "company-overview") ?? sections[0];       // JC-FN-D
if (drop.summary) target.markdown = drop.summary;
if (drop.deckUrl) target.citations = [{ label: "Deck (Slack)", kind: "deck", date: isoDate(drop.droppedAt), url: drop.deckUrl }];
const data = {
  title: drop.companyName, companyId: drop.companyId, portfolioCompanyId: drop.portfolioCompanyId,
  companyNamePending: drop.companyId || drop.portfolioCompanyId ? null : drop.companyName,
  ownerId: owner, visibility: "TEAM", decision: "IN_PROGRESS", draftedByMarge: true,  // Q161 A, JC-FN-H
  round: drop.round, ask: drop.ask, templateVersion: template.version,
  createKey: sha256Hex(`drop:${drop.id}`),   // one memo per drop, even on a double click
  sections: { create: sectionCreateData(sections, shareDefault, actor.id, null) },
};
```
Extract `sectionCreateData` from `createMemo` (`memo-actions.ts:182-206`) so both use it; `createMemo`'s output must be byte-identical (existing tests). Revisions are edited by the actor (the person who clicked), `via: null`. Audit `MEMO_CREATED` under the actor with `{ memoId, sectionCount, draftedByMarge: true, source: "funnel", dropId, ownerId: owner }`.

**WS181.3 Audit.** `DROP_SORTED` `{ dropId, from, to, version, ...(undo ? { undo: true } : {}), ...(memoId ? { memoId } : {}) }`; the Undo archive also writes `MEMO_ARCHIVED` with `{ memoId, source: "funnel", dropId }` (`memo-actions.ts:529` shape). Add labels to `ACTION_OVERRIDES` in `src/app/admin/audit/audit-table.tsx:44`: `DROP_CREATED: "Deck filed to sort"`, `DROP_SORTED: "Deck sorted"` (Nosa checks).

**WS181.4 Routes** (`requireAdmin`, try/catch, `force-dynamic`, like `src/app/api/admin/memos/[id]/decision/route.ts`):
- `GET /api/admin/memos/drops?window=week|twoWeeks|all&status=unsorted|later|passed` → `{ rows, older, truncated }`. Rows: id, company label (`memoCompanyRef` shape plus `companyName`), dropper name (no email), `droppedAt`, summary, round, ask, deckUrl, status, sorter name, `sortedAt`, `memoId` (only when the memo is not archived), `version`, `alsoDropped` (JC-FN-F), `hasMemo` (another visible, unarchived memo on the same linked company; JC-FN-G). `older` = unsorted drops before the window. Cap 100, newest first by `droppedAt`.
- `POST /api/admin/memos/drops/[id]/sort` → `sortDrop`; `memoResponse`-style errors.

**WS181.5 `src/lib/memo-funnel.ts` (new, pure)**: `FUNNEL_WINDOWS` (7 / 14 / all), `parseWindow`, `windowStart`, `FUNNEL_SORTS` (`p` Pass → PASSED, `l` Later → LATER, `e` Evaluate → EVALUATING), `FUNNEL_CAP = 100`. As in revision 1, minus the deck-citation picker.

**WS181.6 tests.** Every transition and refusal; version conflict; Undo refused after a section save, a stage move or a Marge write; re-Evaluate reuses the archived memo; dropper not an admin any more → actor owns; template without `company-overview` → first section; `createMemo` snapshot unchanged; audit rows carry no names or text.

**Acceptance.**
- [ ] Pass/Later change only the drop. Evaluate creates exactly one TEAM memo in Evaluating, owned by the dropper, titled with the company, linked as the drop was, round/ask and summary/deck carried over.
- [ ] Undo puts the drop back in To sort and hides the untouched memo; re-Evaluate brings the same memo back.
- [ ] Once anyone has worked on the memo, Undo and Pass/Later are refused with a sentence.

**UX impact.** None outside the new list; the memo board shows Evaluated memos like any other TEAM memo. **Cost impact.** None.

## WS182 — The "To sort" list beside the memo board, ~1.5 days

**Goal.** On the Tuesday call: open Memos, press "To sort", sort every new deck in one click or key each while the board beside it updates.

**WS182.1 `src/app/admin/memos/memos-client.tsx`.**
- A "To sort" button with the unsorted count in the tab row next to the Board/List switch (`:349`). Board view only; from List it switches to Board and opens.
- Open state in the URL, `?sort=1`, read like `tab` (`:68`), so a Tuesday bookmark works. Opening sets `tab=team` (JC-FN-J).
- Desktop (≥1280px): the list on the left, 360px, sticky, its own scroll; the board keeps its horizontal scroll. Below 1280px and on phone: the list above the board, full width.
- After Evaluate or its Undo, call the board's `load()` (`:100`) and then `flashLanded(memoId)` (`:180`).

**WS182.2 `src/components/admin/memos/to-sort-list.tsx` (new).** Fetches `/api/admin/memos/drops`. Header: "To sort" and the count, a segmented control "7 days · 2 weeks · All" (Q162), and a small filter "To sort · Later · Passed" (Q163 A). Each row:
```
Acme                                              [Pass] [Later] [Evaluate]
Dropped by <name> · Tue 25 Nov · Seed · $X · Deck ↗
Two-line plain-text summary, clamped; "More" expands it.
```
- Title: company label (`MemoCompanyLabel`, so "Not in Molly yet: Acme" reads as on the board). Not a link until Evaluated.
- Meta: dropper's name, drop date (`boardTime` style under 14 days, else "25 Nov"), round · ask when set, "Deck ↗" opening `deckUrl` in a new tab (`rel="noopener noreferrer"`) with the tooltip **"Opens in Slack. Only members of the drop channel can open it."** (F196), "Also dropped 18 Nov" (JC-FN-F), "Has a memo · Open" (JC-FN-G).
- Buttons: `Button` size sm, outline; Evaluate primary. Each accessible name includes the company ("Evaluate Acme").
- Sorting: POST `…/drops/{id}/sort` with `{ to, expectedVersion }`, optimistic. Success: the row greys in place and shows "→ Passed · Undo" (or "→ Evaluating · Open memo · Undo"); `toast.undo` as on the board (`memos-client.tsx:206`). Undo posts `{ to: "UNSORTED", undo: true }`. 409: roll back, toast with Reload (the board's wording, `:215`); 400/403/404: show the sentence and refetch. Put the error handling in one small helper shared with the board's `move`.
- Sorted rows stay, greyed, until reload; "Hide sorted" toggle at the bottom, off by default.
- Footer: "3 older drops still to sort · Show" when `older > 0` (switches to All). Nothing is ever sorted or hidden by itself.
- Empty: "Nothing to sort from the last 7 days." (one-line EmptyState). Nosa checks every string.
- Keyboard, only when a row has focus: `j`/`k`/↑/↓ move, `p` / `l` / `e` sort, `z` undoes the last sort, Enter opens the memo when there is one. Skip when focus is in an input or menu, or a modifier is held (guard as in `memo-board-card.tsx:62-66`); stop propagation so the page-wide `j`/`k` row keys (`src/lib/shortcuts.ts:199-200`) don't also fire. `p`, `l` and `z` are free; `e` is Team Board only (`:204`). Add four "To sort: …" lines to `SHORTCUT_HELP` (`:195-214`).
- A polite live region announces "Acme moved to Evaluating".
- Admin-only: the page is under `/admin` and both routes use `requireAdmin`.

**WS182.3 `scripts/visual/setup.ts` and `scripts/visual/shoot.ts`.** Seed four drops with placeholder names (Acme, Example Labs, Sample Co, Demo Ltd): one older than 7 days, one with deck link `https://example.slack.com/files/U000/F000/deck.pdf`, one with round "Seed" and ask "$X", one already Later. Shoot key `memos-sort` opens `/admin/memos?sort=1`.

**Acceptance.**
- [ ] "To sort" opens beside the board on desktop and above it on phone; `?sort=1` reopens it.
- [ ] The week's unsorted drops, newest first; the older line counts the rest; Later and Passed are one click away.
- [ ] Pass / Later file the drop; Evaluate puts a new memo in the board's Evaluating column; the audit log shows "Deck sorted" and "Memo created".
- [ ] Undo by link, toast or `z` restores the row and removes the untouched memo from the board.
- [ ] Keyboard alone can sort a whole week.
- [ ] Board, List, memo page and share links look and behave exactly as before with the list closed (`npm run shoot -- --pages memos,memos-sort --viewports desktop,wide,phone`).

**UX impact.** Additive: one new button on the Memos page, closed by default; nothing else changes for admins, and nothing at all for founders, LPs or share-link readers. **Cost impact.** None.

## WS183 — Marge finds drops moved to Evaluating: drop_list, ~0.5 day

**Goal.** Marge can see which drops were sorted, and for an Evaluated one the memo Molly created, so it can offer the dropper the full draft.

**WS183.1 `src/lib/marge-tools/drops.ts` — `drop_list` (`dm` tier, JC-FN-K).**
```ts
export const dropListInput = z.object({
  status: z.enum(["to_sort", "passed", "later", "evaluating"]).optional(),
  sortedSince: z.string().optional().describe("YYYY-MM-DD: drops sorted on or after this day"),
  droppedSince: z.string().optional().describe("YYYY-MM-DD"),
  mine: z.boolean().optional().describe("only drops the requester dropped"),
  limit: z.number().int().min(1).max(50).optional(),
});
```
Rows (`structured`): `dropId`, `company` (label), `companyName`, `status` (label), `droppedAt`, `sortedAt`, `sortedBy` (name, never email), `dropper` ("you" or name), `round`, `ask`, `memoId`, `memoUrl` (only when Evaluating and the memo is not archived). Text: one line per drop. Newest `sortedAt` first when `sortedSince` is given, else newest `droppedAt`. Bad date → `ToolError`.

Marge's flow (Marge's side, for the contract): after the call, as each dropper, `drop_list { status: "evaluating", sortedSince, mine: true }` → DM "Acme moved to Evaluating; shall I draft the full memo?" → `memo_get` → `memo_update_section` per section, each confirmed (the memo is theirs, F191; sources team-visible only, as Marge already does).

**WS183.2 tests.** Each filter; `mine`; archived memo hides `memoUrl`; no email anywhere in text or `structured`; flag off = not listed.

**Acceptance.** Marge can list this week's Evaluated drops with their memo ids. **UX impact.** None in Molly. **Cost impact.** None.

## Order and estimate

1. Joseph answers Q160–Q163.
2. Send the contract proposal below to Marge's lead; agree the two tools before WS180 ships.
3. WS180 → Joseph's db push → WS181 → WS182 (usable with seeded or real drops) → WS183. Then Joseph turns on `MARGE_DROP_TOOLS` and Marge's lead turns on their side.

| WS | What | Estimate |
|---|---|---|
| WS180 | Drops table and Marge's drop_create (db push) | 1.25 d |
| WS181 | Sorting, Evaluate creates the memo, Undo, audit | 1 d |
| WS182 | The To sort list beside the board | 1.5 d |
| WS183 | Marge's drop_list | 0.5 d |
| | **Total** | **4.25 d** |

One additive table (db push), one new on/off switch in Vercel, no new package, no new service, no new cost line.

## Contract proposal for Marge's lead (send as is)

> Joseph chose a light "to sort" item in Molly per drop, with the memo created only when a deck is moved to Evaluating. Here is what Molly proposes to build. Both tools are new and sit behind their own switch, `MARGE_DROP_TOOLS`; nothing you call today changes.
>
> **1. `drop_create` — file one dropped deck to sort.**
> Inputs: `companyName` (1-200, as in the deck; required), optional `companyId` or `ledgerId` (only if `company_match` found it; never both), `droppedAt` (ISO time of the Slack upload; within the last year, not in the future), optional `summary` (plain text, up to 600 characters, at most 3 lines; no markdown), optional `round` (up to 40) and `ask` (up to 80), same one-line rules as `memo_create`, optional `deckUrl` (must be an `https://…slack.com/…` link: the file permalink), `idempotencyKey` (8-100 of letters, digits, `-` or `_`; one per dropped file, reused on retry), `dryRun` (defaults to true).
> Behaviour: dry run returns a preview and changes nothing; apply files the drop and returns `{ dropId, duplicate, url }`. The same key again returns the first drop with `duplicate: true`. You act as the person who dropped the file, so they must be a Molly admin; anyone else is refused as today. Molly does not link by name on its own; if the name looks like a company already in Molly, the preview says so and you may pass its id. No memo text is written, nothing is sent, and the drop is visible to Molly admins only.
> Tier, pending Joseph's decision: Molly recommends the ordinary `write` tier (as for board cards): callable from the drop channel, with your one-time token bound to the exact arguments, so you can apply right after your own dry run without a Confirm card per deck. If Joseph prefers, it will be `dm_write` with a Confirm per drop instead. I'll confirm which.
>
> **2. `drop_list` — see what happened to drops (DM only).**
> Inputs, all optional: `status` (`to_sort` | `passed` | `later` | `evaluating`), `sortedSince` and `droppedSince` (YYYY-MM-DD), `mine` (only drops the requester dropped), `limit` (1-50). Each row: `dropId`, company, `status`, `droppedAt`, `sortedAt`, who sorted it (name), dropper ("you" or name), round, ask, and for Evaluating drops `memoId` and `memoUrl`. No email addresses.
>
> **What Evaluate does in Molly.** It creates a draft memo shared with the team, owned by the person who dropped the deck (pending Joseph's decision), stage Evaluating, titled with the company, linked to the company as the drop was, with round and ask carried over, the summary as the opening text of the "Company overview" section and a deck citation pointing at the Slack link. All template sections are present and otherwise empty. Since the memo is the dropper's, your existing `memo_get` and `memo_update_section` work on it for them, with their Confirm as today. Pass and Later only file the drop; those decks never become memos. If someone undoes an Evaluate before anyone has written in the memo, the memo is hidden again and `drop_list` no longer returns its `memoUrl`.
>
> **Questions for you.**
> 1. Is one Confirm per section acceptable for the full draft (up to 12 on the current template)? If not, we could later add a tool that fills only the empty sections of a memo in one confirmed write. Not in this plan.
> 2. Will you call `drop_list` on a schedule (for example after the Tuesday call) or only when someone asks?
> 3. Is the Slack upload time what you'd send as `droppedAt`, and is the Slack file id a good basis for `idempotencyKey`?
> 4. Anything you'd like added to or removed from the inputs above?
