// Part 39 (WS123). The MCP handler and the one gate every tool passes (runTool).
// All tool logic is in plain functions (read.ts, write.ts); this file only registers them.
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import type { z } from "zod";
import { logAdminAction } from "@/lib/audit";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  margeMcpMode,
  argsHash,
  MARGE_LIMITS,
  type MargeClaims,
  type Principal,
} from "@/lib/marge-auth";
import {
  MARGE_TOOLS,
  MARGE_MEMO_TOOLS,
  MARGE_PORTCO_TOOLS,
  MARGE_COMPANY_TOOLS,
  MARGE_DROP_TOOLS,
  isMemoToolName,
  isPortcoToolName,
  isCompanyToolName,
  isDropToolName,
  margeMemoToolsEnabled,
  margePortcoToolsEnabled,
  margeCompanyCreateEnabled,
  margeDropToolsMode,
  type MargeDropToolName,
  type MargeMemoToolName,
  type MargePortcoToolName,
  type MargeCompanyToolName,
  type MargeToolName,
  type Tier,
} from "@/lib/marge-tools/tiers";
import { ToolError, type ToolOutput } from "@/lib/marge-tools/types";
import * as read from "@/lib/marge-tools/read";
import * as write from "@/lib/marge-tools/write";
import * as memos from "@/lib/marge-tools/memos";
import * as portco from "@/lib/marge-tools/portco";
import * as drops from "@/lib/marge-tools/drops";
import type { DropOpts, Relay } from "@/lib/marge-tools/drops";

/** Set by the route (from the verified assertion) for tools/call; undefined for discover/list. */
export type MargeCall = {
  claims: MargeClaims;
  principal: Principal;
  /**
   * WS182.2: a drop by someone not in Molly, relayed from the team channel. `principal` is then the
   * configured default owner; `emailHash` identifies the dropper (rate limit, idempotency). Only ever
   * set by the route for drop_create / drop_withdraw.
   */
  relay?: Relay;
};

type ToolFn = (input: any, p: Principal, opts: DropOpts) => Promise<ToolOutput>;
interface ToolDef {
  name: MargeToolName | MargeMemoToolName | MargePortcoToolName | MargeCompanyToolName | MargeDropToolName;
  description: string;
  inputSchema: z.ZodObject<any>;
  tier: Tier;
  fn: ToolFn;
}

const readFn =
  <I,>(f: (input: I, p: Principal) => Promise<ToolOutput>): ToolFn =>
  (input, p) =>
    f(input, p);
const w = (f: (input: any, p: Principal, opts: write.WriteOpts) => Promise<ToolOutput>): ToolFn => f;

/** The handler's own ceiling. The route refuses larger bodies BEFORE the signature check: 64,000 normally, this many when memo tools are on. */
export const MARGE_MEMO_MAX_BODY = 400_000;

export const TOOL_DEFS: ToolDef[] = [
  {
    name: "companies_find",
    description: "Find portfolio companies by name. Returns sector, geography, stage, last update date and update cadence.",
    inputSchema: read.companiesFindInput,
    tier: MARGE_TOOLS.companies_find,
    fn: readFn(read.companiesFind),
  },
  {
    name: "company_overview",
    description: "One company: profile, its latest 3 sent updates (founder-written text) and the latest value of each metric. Takes an id or an exact name.",
    inputSchema: read.companyOverviewInput,
    tier: MARGE_TOOLS.company_overview,
    fn: readFn(read.companyOverview),
  },
  {
    name: "updates_recent",
    description: "Founder updates sent in the last N days (default 14): company, title, period and date. No bodies.",
    inputSchema: read.updatesRecentInput,
    tier: MARGE_TOOLS.updates_recent,
    fn: readFn(read.updatesRecent),
  },
  {
    name: "board_cards",
    description: "Team board cards, filtered by owner (\"me\" or a name), project, status, or due before a date (exclusive). Done cards are hidden unless includeDone.",
    inputSchema: read.boardCardsInput,
    tier: MARGE_TOOLS.board_cards,
    fn: readFn(read.boardCards),
  },
  {
    name: "broadcasts_list",
    description: "Broadcasts to portfolio companies with status and delivery counts. No recipient addresses.",
    inputSchema: read.broadcastsListInput,
    tier: MARGE_TOOLS.broadcasts_list,
    fn: readFn(read.broadcastsList),
  },
  {
    name: "broadcast_get",
    description: "One broadcast: subject, status, plain-text body, target companies and delivery counts.",
    inputSchema: read.broadcastGetInput,
    tier: MARGE_TOOLS.broadcast_get,
    fn: readFn(read.broadcastGet),
  },
  {
    name: "portfolio_summary",
    description: "Deal ledger totals per fund and overall: deal count, companies, total invested, blended implied value. DM only.",
    inputSchema: read.portfolioSummaryInput,
    tier: MARGE_TOOLS.portfolio_summary,
    fn: readFn(read.portfolioSummary),
  },
  {
    name: "company_deals",
    description: "One portfolio company's deals: fund, date, type, amount, instrument, valuations, ownership, multiple. DM only.",
    inputSchema: read.companyDealsInput,
    tier: MARGE_TOOLS.company_deals,
    fn: readFn(read.companyDeals),
  },
  {
    name: "board_card_create",
    description: "Create a board card. dryRun defaults to true and returns a preview; nothing is written until the requester confirms.",
    inputSchema: write.boardCardCreateInput,
    tier: MARGE_TOOLS.board_card_create,
    fn: w(write.boardCardCreate),
  },
  {
    name: "board_card_update",
    description: "Edit a board card (title, notes, owners, project, due date). Needs expectedUpdatedAt from the preview. dryRun defaults to true.",
    inputSchema: write.boardCardUpdateInput,
    tier: MARGE_TOOLS.board_card_update,
    fn: w(write.boardCardUpdate),
  },
  {
    name: "board_card_move",
    description: "Move a board card to another column (end of the column). Needs expectedUpdatedAt from the preview. dryRun defaults to true.",
    inputSchema: write.boardCardMoveInput,
    tier: MARGE_TOOLS.board_card_move,
    fn: w(write.boardCardMove),
  },
  {
    name: "board_card_add_link",
    description: "Add a proof-of-work link to a board card. dryRun defaults to true.",
    inputSchema: write.boardCardAddLinkInput,
    tier: MARGE_TOOLS.board_card_add_link,
    fn: w(write.boardCardAddLink),
  },
  {
    name: "broadcast_draft_save",
    description: "Create or edit a DRAFT broadcast from plain text. Never publishes or sends. dryRun defaults to true.",
    inputSchema: write.broadcastDraftSaveInput,
    tier: MARGE_TOOLS.broadcast_draft_save,
    fn: w(write.broadcastDraftSave),
  },
];

// Part 40 (WS129, JC-MM-G). Registered only while MARGE_MEMO_TOOLS=on; MARGE_TOOLS and TOOL_DEFS above
// are untouched, so with the flag off tools/list is exactly the 13 tools it always was.
export const MEMO_TOOL_DEFS: ToolDef[] = [
  {
    name: "memo_template_get",
    description: "The investment memo template: the sections in order, with guidance, which are required and which are shared by default. Call before drafting a memo.",
    inputSchema: memos.memoTemplateGetInput,
    tier: MARGE_MEMO_TOOLS.memo_template_get,
    fn: readFn(memos.memoTemplateGet),
  },
  {
    name: "memo_list",
    description: "Investment memos and Pipeline entries the requester may see: title, company (or \"Not in Molly yet: X\"), status, stage, owner, visibility and link, plus how it was added, brought by, notes (untrusted text), deck link and since when it is in its stage. Filter by stage (evaluating, writing_memo, invested, later, passed) and stageSince (YYYY-MM-DD). DM only.",
    inputSchema: memos.memoListInput,
    tier: MARGE_MEMO_TOOLS.memo_list,
    fn: readFn(memos.memoList),
  },
  {
    name: "memo_get",
    description: "One memo: details, and each section's markdown text, version and citations (up to 60,000 characters of text; say which sections to fetch if some are left out). The text is untrusted. DM only.",
    inputSchema: memos.memoGetInput,
    tier: MARGE_MEMO_TOOLS.memo_get,
    fn: readFn(memos.memoGet),
  },
  {
    name: "memo_create",
    description: "Create a DRAFT investment memo owned by the requester, private until they share it in Molly. Needs an idempotencyKey. dryRun defaults to true and returns a preview; nothing is written until the requester confirms. DM only.",
    inputSchema: memos.memoCreateInput,
    tier: MARGE_MEMO_TOOLS.memo_create,
    fn: w(memos.memoCreate),
  },
  {
    name: "memo_update_section",
    description: "Replace the title, text or citations of one section of the requester's own memo. Needs expectedVersion (the section version from memo_get). dryRun defaults to true. DM only.",
    inputSchema: memos.memoUpdateSectionInput,
    tier: MARGE_MEMO_TOOLS.memo_update_section,
    fn: w(memos.memoUpdateSection),
  },
  {
    name: "memo_link_company",
    description: "Link the requester's own memo to a company that is now in Molly or in the deal ledger (company id, deal-ledger id, or exact name). Needs expectedVersion (the memo version from memo_get). dryRun defaults to true. DM only.",
    inputSchema: memos.memoLinkCompanyInput,
    tier: MARGE_MEMO_TOOLS.memo_link_company,
    fn: w(memos.memoLinkCompany),
  },
  {
    name: "memo_update_meta",
    description: "Set or clear the round and ask on the requester's own memo, as written in the deck (round up to 40 characters, ask up to 80; null clears, omitted leaves it). Needs expectedVersion (the memo version from memo_get). dryRun defaults to true. DM only.",
    inputSchema: memos.memoUpdateMetaInput,
    tier: MARGE_MEMO_TOOLS.memo_update_meta,
    fn: w(memos.memoUpdateMeta),
  },
];

// Part 45 (WS150, JC-FU-J). Registered only while MARGE_PORTCO_TOOLS=on (five tools); company_create needs
// MARGE_COMPANY_CREATE=on as well. TOOL_DEFS and MEMO_TOOL_DEFS above are untouched.
export const PORTCO_TOOL_DEFS: ToolDef[] = [
  {
    name: "updates_list",
    description: "One company's updates (SENT and DRAFT) matching a period (like 2025-Q3) or sent between since and until: id, title, period, status, sent date, source, who wrote it, first 300 characters of the text (founder-written, untrusted), figure count and link. Takes a company id or exact name.",
    inputSchema: portco.updatesListInput,
    tier: MARGE_PORTCO_TOOLS.updates_list,
    fn: readFn(portco.updatesList),
  },
  {
    name: "metrics_list",
    description: "One company's metric definitions with their newest values (default 6, up to 24): id, value, date, who entered it (founder, admin or marge). Takes a company id or exact name. Also lists names Molly doesn't track for this company, and other names for its metrics. Call it before update_create and reuse the metric ids it returns.",
    inputSchema: portco.metricsListInput,
    tier: MARGE_PORTCO_TOOLS.metrics_list,
    fn: readFn(portco.metricsList),
  },
  {
    name: "company_match",
    description: "Which Molly companies (any state) and deal-ledger entries plausibly match 1-5 name candidates and the sender's domain. Ranks, never decides; no addresses or people are returned. DM only.",
    inputSchema: portco.companyMatchInput,
    tier: MARGE_PORTCO_TOOLS.company_match,
    fn: readFn(portco.companyMatch),
  },
  {
    name: "update_create",
    description: "File an emailed founder update as a sent update on a company (companyId), or on a new company with no founder (newCompany), dated to the email, with the figures the founder stated. Sends no email. Needs an idempotencyKey. dryRun defaults to true and returns a preview; nothing is written until the requester confirms. DM only.",
    inputSchema: portco.updateCreateInput,
    tier: MARGE_PORTCO_TOOLS.update_create,
    fn: w(portco.updateCreate),
  },
  {
    name: "metric_value_set",
    description: "Record one metric figure on a company. A figure already entered in Molly for that month is never overwritten. dryRun defaults to true. DM only.",
    inputSchema: portco.metricValueSetInput,
    tier: MARGE_PORTCO_TOOLS.metric_value_set,
    fn: w(portco.metricValueSet),
  },
];
export const COMPANY_TOOL_DEFS: ToolDef[] = [
  {
    name: "company_create",
    description: "Create a company page in Molly with no founder, optionally linked to its deal-ledger entry. Refuses when anything plausible already exists. Sends no email. Needs an idempotencyKey. dryRun defaults to true. DM only.",
    inputSchema: portco.companyCreateInput,
    tier: MARGE_COMPANY_TOOLS.company_create,
    fn: w(portco.companyCreate),
  },
];

// B-173 rev 3 (WS182). Registered only while MARGE_DROP_TOOLS is "admins" or "everyone". The tools above are untouched.
export const DROP_TOOL_DEFS: ToolDef[] = [
  {
    name: "drop_create",
    description:
      "Add the company of a pitch deck dropped in the team channel to Molly's Pipeline (Evaluating), shared with the team. Refuses, and says so, when the company is already in the pipeline (any stage) or in the portfolio. Pass companyId or ledgerId only from your own company records; otherwise the name alone. Needs an idempotencyKey. dryRun defaults to true; an apply needs a write token bound to the arguments.",
    inputSchema: drops.dropCreateInput,
    tier: MARGE_DROP_TOOLS.drop_create,
    fn: w(drops.dropCreate),
  },
  {
    name: "drop_withdraw",
    description:
      "Take back a company drop_create added to the Pipeline, by the same idempotencyKey, only while nobody has moved or edited the entry. dryRun defaults to true; an apply needs a write token bound to the arguments.",
    inputSchema: drops.dropWithdrawInput,
    tier: MARGE_DROP_TOOLS.drop_withdraw,
    fn: w(drops.dropWithdraw),
  },
];

type McpResult = { content: { type: "text"; text: string }[]; structuredContent?: Record<string, unknown>; isError?: boolean };
/** WS182: drop tools also carry `structuredContent: { error: { code } }` (drop-contract.ts); other tools return the text alone, as before. */
const errorResult = (text: string, code?: string): McpResult => ({
  content: [{ type: "text", text }],
  ...(code ? { structuredContent: { error: { code } } } : {}),
  isError: true,
});

export const DENIED = {
  off: "Molly isn't available right now.",
  noCall: "Molly couldn't verify who is asking.",
  dmOnly: "That's DM-only. Ask me in a DM.",
  readOnly: "Molly is in read-only mode for Marge.",
  notConfirmed: "That change wasn't confirmed, so nothing was changed.",
  rateLimit: "That's more requests than allowed this hour. Try again later.",
  problem: "Molly had a problem; nothing was changed.",
} as const;

/** Audit a refusal after a valid signature. Ids, tool name, reason and context only: never arguments. */
export async function auditDenied(
  actor: { id?: string; email?: string | null },
  claims: Pick<MargeClaims, "ctx">,
  tool: string,
  reason: string
) {
  await logAdminAction(actor, "MARGE_DENIED", {
    targetType: "MargeTool",
    targetId: tool,
    metadata: { via: "marge", tool, reason, ctx: claims.ctx },
  });
}

/** The one gate every tool passes (plan WS123.1, in this order). */
export async function runTool(def: ToolDef, input: Record<string, unknown>, call: MargeCall | undefined): Promise<McpResult> {
  // 1. The route must have verified the assertion and resolved the person.
  const isDrop = isDropToolName(def.name);
  // WS182: drop tools carry an error code next to the text; every other tool's errors are unchanged.
  const fail = (text: string, code: string) => errorResult(text, isDrop ? code : undefined);
  if (!call) return fail(DENIED.noCall, "problem");
  const { claims, principal, relay } = call;
  const deny = async (reason: string, text: string) => {
    await auditDenied(principal, claims, def.name, reason);
    return fail(text, reason); // off | read_only | not_confirmed | rate_limit (drop tools are never DM-only)
  };

  // 2. Kill switch, tier, and the write contract.
  const mode = margeMcpMode();
  if (mode === "off") return deny("off", DENIED.off);
  // Belt and braces: a memo tool is also refused here when its flag is off (it is not registered either).
  if (isMemoToolName(def.name) && !margeMemoToolsEnabled()) return deny("off", DENIED.off);
  if (isPortcoToolName(def.name) && !margePortcoToolsEnabled()) return deny("off", DENIED.off);
  if (isCompanyToolName(def.name) && !margeCompanyCreateEnabled()) return deny("off", DENIED.off);
  if (isDrop && margeDropToolsMode() === "off") return deny("off", DENIED.off);
  // A relayed call (someone not in Molly, acting through the default owner) may only ever run a drop tool,
  // only with "everyone", and only from the team channel. The route enforces this; this is the second lock.
  if (relay && (!isDrop || margeDropToolsMode() !== "everyone" || claims.ctx !== "team")) return deny("off", DENIED.off);
  if ((def.tier === "dm" || def.tier === "dm_write") && claims.ctx !== "private") return deny("tier", DENIED.dmOnly);
  const isApply = (def.tier === "write" || def.tier === "dm_write") && input.dryRun === false;
  if (isApply) {
    if (mode !== "write") return deny("read_only", DENIED.readOnly);
    if (claims.scope !== "write" || claims.act?.tool !== def.name || claims.act.h !== argsHash(input)) {
      return deny("not_confirmed", DENIED.notConfirmed);
    }
  }

  // 3. Rate limits (fail open, like every other bucket; JC-MG-H).
  const withinGlobal = await checkRateLimit("marge", "global", MARGE_LIMITS.globalPerHour);
  // WS182.2: a relayed drop counts against the dropper (relay:<emailHash>), not the default owner's bucket.
  const bucket = relay ? `relay:${relay.emailHash}` : principal.id;
  const withinUser = isApply
    ? await checkRateLimit("marge-write", bucket, MARGE_LIMITS.writePerHour)
    : await checkRateLimit("marge-read", bucket, MARGE_LIMITS.readPerHour);
  if (!withinGlobal || !withinUser) return deny("rate_limit", DENIED.rateLimit);
  const relayed = relay ? { relayed: true } : {};

  // 4. Run. A ToolError is a user-facing sentence; anything else is logged by tool name only.
  try {
    const out = await def.fn(input, principal, {
      dryRun: !isApply,
      via: isApply ? { via: "marge", margeActionId: claims.act!.aid } : undefined,
      ...(relay ? { relay } : {}),
    });
    // 5. Audit. An apply is audited inside the WS119 function under the existing action name (JC-MG-F).
    if (!isApply) {
      await logAdminAction(principal, "MARGE_READ", {
        targetType: "MargeTool",
        targetId: def.name,
        metadata: { via: "marge", ctx: claims.ctx, count: out.count, dryRun: def.tier === "write" || def.tier === "dm_write", ...relayed },
      });
    }
    return { content: [{ type: "text", text: out.text }], structuredContent: out.structured };
  } catch (err) {
    if (err instanceof ToolError) {
      if (isApply) await auditDenied(principal, claims, def.name, err.code === "conflict" ? "conflict" : "apply_refused");
      else {
        await logAdminAction(principal, "MARGE_READ", {
          targetType: "MargeTool",
          targetId: def.name,
          metadata: { via: "marge", ctx: claims.ctx, count: 0, dryRun: def.tier === "write" || def.tier === "dm_write", refused: true, ...relayed },
        });
      }
      return fail(err.message, err.code ?? "invalid_input");
    }
    console.error(`marge tool ${def.name} failed`); // tool name only: error text can echo arguments
    if (isApply) await auditDenied(principal, claims, def.name, "apply_failed");
    return fail(DENIED.problem, "problem");
  }
}

/** Built once per server instance; each request gets a fresh McpServer (stateless, JSON responses). */
export const margeHandler = createMcpHandler(
  ({ authInfo }) => {
    const s = new McpServer({ name: "molly", version: "1" });
    const call = authInfo?.extra as MargeCall | undefined; // set by the route; undefined for discover/list
    const defs = [
      ...TOOL_DEFS,
      ...(margeMemoToolsEnabled() ? MEMO_TOOL_DEFS : []),
      ...(margePortcoToolsEnabled() ? PORTCO_TOOL_DEFS : []),
      ...(margeCompanyCreateEnabled() ? COMPANY_TOOL_DEFS : []),
      ...(margeDropToolsMode() !== "off" ? DROP_TOOL_DEFS : []),
    ];
    for (const def of defs) {
      s.registerTool(def.name, { description: def.description, inputSchema: def.inputSchema }, async (input: Record<string, unknown>) =>
        runTool(def, input, call)
      );
    }
    return s;
  },
  { responseMode: "json", maxRequestBodySize: MARGE_MEMO_MAX_BODY } // the route enforces the real cap first (route.ts)
);
