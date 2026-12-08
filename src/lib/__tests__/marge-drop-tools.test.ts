import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import * as jose from "jose";
import crypto from "crypto";

// B-173 rev 3 (WS182.4): drop_create and drop_withdraw through the real route, the real gate (runTool),
// the real tool functions and the real addToPipeline, against a small fake database that evaluates the
// `where` clauses. Placeholder people only.

type Row = Record<string, any>;
const state = vi.hoisted(() => ({
  memos: [] as Row[],
  companies: [] as Row[],
  ledger: [] as Row[],
  users: [] as Row[],
  writes: 0,
}));

function matches(where: Row | undefined, row: Row): boolean {
  if (!where) return true;
  return Object.entries(where).every(([k, v]) => {
    if (k === "AND") return (v as Row[]).every((w) => matches(w, row));
    if (k === "OR") return (v as Row[]).some((w) => matches(w, row));
    if (v && typeof v === "object" && !(v instanceof Date)) {
      if ("equals" in v) return typeof row[k] === "string" && row[k].toLowerCase() === String(v.equals).toLowerCase();
      return row[k] != null && matches(v as Row, row[k]);
    }
    return (row[k] ?? null) === (v ?? null);
  });
}
const withLedger = (m: Row) => ({ ...m, portfolioCompany: m.portfolioCompanyId ? state.ledger.find((l) => l.id === m.portfolioCompanyId) ?? null : null });
const byUpdated = (a: Row, b: Row) => b.updatedAt.getTime() - a.updatedAt.getTime();
const ledgerOut = (l: Row) => ({ companyId: null, ...l, _count: { deals: l.deals ?? 0 } });

vi.mock("@/lib/db", () => {
  const db: Row = {
    user: {
      findUnique: vi.fn(async ({ where }: Row) => state.users.find((u) => u.googleId === where.googleId) ?? null),
      findFirst: vi.fn(async ({ where }: Row) => state.users.find((u) => matches(where, u)) ?? null),
    },
    rateLimitCounter: { create: vi.fn(async () => ({})) },
    memo: {
      findUnique: vi.fn(async ({ where }: Row) => {
        const m = state.memos.find((x) => x.createKey === where.createKey);
        return m ? { ...m, _count: { shareLinks: (m.shareLinks ?? []).length } } : null;
      }),
      findFirst: vi.fn(async ({ where }: Row) => state.memos.map(withLedger).filter((m) => matches(where, m)).sort(byUpdated)[0] ?? null),
      findMany: vi.fn(async ({ where }: Row) => state.memos.map(withLedger).filter((m) => matches(where, m))),
      create: vi.fn(async ({ data }: Row) => {
        state.writes++;
        if (data.createKey && state.memos.some((m) => m.createKey === data.createKey)) throw Object.assign(new Error("unique"), { code: "P2002" });
        const { sections, ...rest } = data;
        const id = `new${state.memos.length + 1}`;
        const row = { id, version: 1, archivedAt: null, updatedAt: new Date(), ...rest, sections: sections.create.map((s: Row) => ({ ...s, version: 1 })) };
        state.memos.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: Row) => {
        state.writes++;
        return Object.assign(state.memos.find((m) => m.id === where.id)!, data);
      }),
      updateMany: vi.fn(async ({ where, data }: Row) => {
        state.writes++;
        const rows = state.memos.filter((m) => matches(where, m));
        rows.forEach((m) => Object.assign(m, data));
        return { count: rows.length };
      }),
    },
    company: {
      findFirst: vi.fn(async ({ where }: Row) => state.companies.find((c) => c.id === where.id) ?? null),
      findMany: vi.fn(async () => state.companies),
    },
    portfolioCompany: {
      findUnique: vi.fn(async ({ where }: Row) => {
        const l = state.ledger.find((x) => x.id === where.id);
        return l ? ledgerOut(l) : null;
      }),
      findFirst: vi.fn(async ({ where }: Row) => {
        const l = state.ledger.find((x) => x.companyId === where.companyId);
        return l ? ledgerOut(l) : null;
      }),
      findMany: vi.fn(async () => state.ledger.map((l) => ({ companyId: null, ...l }))),
    },
    memoTemplate: { findFirst: vi.fn(async () => null) },
  };
  return { db };
});
vi.mock("@/lib/org", () => ({ isAdminEmailDomain: (e: string) => e.toLowerCase().endsWith("@example.com"), SITE_URL: "https://molly.dfs.vc", SITE_HOST: "molly.dfs.vc" }));
const audit = vi.hoisted(() => ({ logAdminAction: vi.fn() }));
vi.mock("@/lib/audit", () => audit);
const limiter = vi.hoisted(() => ({ checkRateLimit: vi.fn(async () => true) }));
vi.mock("@/lib/rate-limit", () => limiter);

import { POST } from "@/app/api/mcp/marge/route";
import { MARGE_TOOLS, MARGE_DROP_TOOLS, margeDropToolsMode } from "@/lib/marge-tools/tiers";
import { argsHash } from "@/lib/marge-hash";
import * as C from "@/lib/marge-tools/drop-contract";

const KID = "marge-test";
const URL_ = "https://molly.dfs.vc/api/mcp/marge";
let priv: jose.CryptoKey;
const SAM = { id: "u1", email: "admin@example.com", name: "Sam Example", googleId: "g-1", roles: ["ADMIN"], status: "APPROVED" };
const OWNER = { id: "u9", email: "owner@example.com", name: "Pat Owner", googleId: "g-9", roles: ["ADMIN"], status: "APPROVED" };
const GUEST = { sub: "g-guest", email: "guest@example.com" }; // a DFS address that has never signed in to Molly
const GUEST_HASH = crypto.createHash("sha256").update(GUEST.email).digest("hex");
const SLACK = "https://example.slack.com/files/U000/F000/deck.pdf";

async function token(over: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000);
  return new jose.SignJWT({
    sub: "g-1", email: "admin@example.com", scope: "read", ctx: "team", jti: crypto.randomUUID(),
    iss: "marge", aud: "molly-mcp", iat: now, exp: now + 60, ...over,
  } as jose.JWTPayload)
    .setProtectedHeader({ alg: "EdDSA", kid: KID, typ: "JWT" })
    .sign(priv);
}
const rpc = (method: string, params?: unknown) => ({ jsonrpc: "2.0", id: 1, method, params });
const responses: string[] = [];
async function post(body: unknown, tok?: string) {
  const res = await POST(
    new Request(URL_, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${tok ?? (await token())}` },
      body: JSON.stringify(body),
    })
  );
  const raw = await res.text();
  responses.push(raw);
  const j = (res.headers.get("content-type") ?? "").includes("text/event-stream") ? JSON.parse(raw.split("\n").find((l) => l.startsWith("data: "))!.slice(6)) : JSON.parse(raw);
  return j;
}
type Result = { isError?: boolean; content: { text: string }[]; structuredContent?: Row };
const call = async (name: string, args: Row, over: Row = {}): Promise<Result> => (await post(rpc("tools/call", { name, arguments: args }), await token(over))).result;
/** An apply, with a write token bound to `hashOf` (default: the same arguments). */
async function apply(name: string, args: Row, over: Row = {}, hashOf?: Row): Promise<Result> {
  const tok = await token({ scope: "write", act: { tool: name, h: argsHash(hashOf ?? args), aid: "act-77" }, ...over });
  return (await post(rpc("tools/call", { name, arguments: { ...args, dryRun: false } }), tok)).result;
}
const names = async () => ((await post(rpc("tools/list", {}))).result.tools as { name: string }[]).map((t) => t.name).sort();
const code = (r: Result) => r.structuredContent?.error?.code;
const drop = (over: Row = {}) => ({ companyName: "Acme", summary: "From the deck: payments for clinics.", deckUrl: SLACK, idempotencyKey: "drop-F000AAA", ...over });

const old = new Date("2026-06-01T00:00:00Z");
const memo = (over: Row): Row => ({
  title: "x", ownerId: "u2", visibility: "TEAM", decision: "IN_PROGRESS", archivedAt: null, companyId: null, portfolioCompanyId: null,
  companyNamePending: null, version: 1, updatedAt: old, sections: [], ...over,
});

const saved = { ...process.env };
const ENV = ["MARGE_ASSERTION_JWKS", "MARGE_MCP_MODE", "MARGE_DROP_TOOLS", "PIPELINE_DEFAULT_OWNER", "MARGE_MEMO_TOOLS", "MARGE_PORTCO_TOOLS", "MARGE_COMPANY_CREATE"];
beforeAll(async () => {
  const k = await jose.generateKeyPair("EdDSA", { crv: "Ed25519", extractable: true });
  priv = k.privateKey;
  process.env.__JWKS = JSON.stringify({ keys: [{ ...(await jose.exportJWK(k.publicKey)), kid: KID, alg: "EdDSA", use: "sig" }] });
});
beforeEach(() => {
  vi.clearAllMocks();
  limiter.checkRateLimit.mockResolvedValue(true);
  for (const k of ENV) delete process.env[k];
  process.env.MARGE_ASSERTION_JWKS = process.env.__JWKS;
  process.env.MARGE_MCP_MODE = "write";
  process.env.MARGE_DROP_TOOLS = "everyone";
  process.env.PIPELINE_DEFAULT_OWNER = "Owner@Example.com ";
  state.users = [SAM, OWNER];
  state.writes = 0;
  state.memos = [];
  state.companies = [
    { id: "c-active", name: "Globex", aliases: [], stage: "ACTIVE" },
    { id: "c-dil", name: "Initech", aliases: [], stage: "DILIGENCE" },
  ];
  state.ledger = [];
  responses.length = 0;
});
afterEach(() => {
  for (const k of ENV) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe("the switch", () => {
  it("unset, empty, off or anything unknown: tools/list is exactly today's, and a drop call does nothing", async () => {
    for (const v of [undefined, "", "off", "on", "true", "1", "admin"]) {
      if (v === undefined) delete process.env.MARGE_DROP_TOOLS;
      else process.env.MARGE_DROP_TOOLS = v;
      expect(margeDropToolsMode()).toBe("off");
      expect(await names(), String(v)).toEqual(Object.keys(MARGE_TOOLS).sort());
      const j = await post(rpc("tools/call", { name: "drop_create", arguments: drop() }));
      expect(j.error ?? j.result?.isError, String(v)).toBeTruthy(); // not registered: tool not found
    }
    expect(state.writes).toBe(0);
  });

  it("admins or everyone (any case): today's tools plus the two drop tools", async () => {
    for (const v of ["admins", "Everyone ", "ADMINS"]) {
      process.env.MARGE_DROP_TOOLS = v;
      expect(await names()).toEqual([...Object.keys(MARGE_TOOLS), ...Object.keys(MARGE_DROP_TOOLS)].sort());
    }
    expect(MARGE_DROP_TOOLS).toEqual({ drop_create: "write", drop_withdraw: "write" });
  });

  it("admins: someone not in Molly is refused exactly as today, with a code", async () => {
    process.env.MARGE_DROP_TOOLS = "admins";
    const r = await call("drop_create", drop({ droppedByName: "Sam Example" }), GUEST);
    expect(r.content[0].text).toBe("Molly doesn't know your Google account. Sign in to molly.dfs.vc with Google once.");
    expect(code(r)).toBe("unknown_user");
    expect(state.writes).toBe(0);
  });
});

describe("drops by Molly admins", () => {
  it("dry run writes nothing and previews; works from the team channel", async () => {
    const r = await call("drop_create", drop());
    expect(r.isError).toBeUndefined();
    const s = r.structuredContent as C.DropCreateStructured;
    expect(s).toMatchObject({ outcome: "created", near: [] });
    expect(s.memoId).toBeUndefined();
    expect(s.preview).toMatchObject({ action: "Add to pipeline", target: "Acme" });
    expect(s.preview!.fields).toContainEqual({ label: "Owner", after: "you" });
    expect(r.content[0].text).toContain("Would add Acme to the pipeline (Evaluating).");
    expect(state.writes).toBe(0);
  });

  it("apply needs the bound write token", async () => {
    const args = drop();
    const notBound = await apply("drop_create", { ...args, companyName: "Acme Two" }, {}, args);
    expect(notBound.content[0].text).toBe("That change wasn't confirmed, so nothing was changed.");
    expect(code(notBound)).toBe("not_confirmed");
    const readToken = await call("drop_create", { ...args, dryRun: false });
    expect(code(readToken)).toBe("not_confirmed");
    expect(state.memos).toHaveLength(0);
  });

  it("apply makes one shared Evaluating entry owned by the dropper, with the summary as notes and an absolute url", async () => {
    const r = await apply("drop_create", drop());
    expect(r.isError).toBeUndefined();
    const s = r.structuredContent as C.DropCreateStructured;
    expect(s).toMatchObject({ outcome: "created", memoId: "new1", url: "https://molly.dfs.vc/admin/memos/new1", duplicate: false, near: [] });
    expect(r.content[0].text).toBe("Added Acme to the pipeline (Evaluating). https://molly.dfs.vc/admin/memos/new1");
    expect(state.memos[0]).toMatchObject({
      ownerId: "u1", visibility: "TEAM", decision: "IN_PROGRESS", addedVia: "marge_drop", draftedByMarge: true,
      broughtByName: null, notes: "From the deck: payments for clinics.", deckUrl: SLACK, companyNamePending: "Acme",
    });
    expect(state.memos[0].createKey).toBe(crypto.createHash("sha256").update("drop:u1:drop-F000AAA").digest("hex"));
    expect(limiter.checkRateLimit).toHaveBeenCalledWith("marge-write", "u1", 30);
    expect(audit.logAdminAction.mock.calls.map((c) => c[1])).toEqual(["PIPELINE_ADDED"]);
  });

  it("the same key twice makes one entry; the second says duplicate", async () => {
    await apply("drop_create", drop());
    const again = await apply("drop_create", drop());
    expect(again.structuredContent).toMatchObject({ outcome: "created", memoId: "new1", duplicate: true });
    expect(again.content[0].text).toContain("Already added Acme");
    expect(state.memos).toHaveLength(1);
  });

  it("a drop for a company in Later leaves it there, marks it dropped again, and names the stage", async () => {
    state.memos.push(memo({ id: "later", title: "Acme", decision: "LATER", version: 3 }));
    const dry = await call("drop_create", drop());
    expect(dry.structuredContent).toMatchObject({ outcome: "already_in_pipeline", memoId: "later", stage: "later", url: "https://molly.dfs.vc/admin/memos/later" });
    const r = await apply("drop_create", drop());
    expect(r.structuredContent).toMatchObject({ outcome: "already_in_pipeline", memoId: "later", stage: "later", url: "https://molly.dfs.vc/admin/memos/later" });
    expect(r.content[0].text).toContain("Acme is already in the pipeline (Later). Nothing added.");
    expect(state.memos).toHaveLength(1);
    expect(state.memos[0]).toMatchObject({ decision: "LATER", version: 3 });
    expect(state.memos[0].lastDroppedAt).toBeInstanceOf(Date);
  });

  it("stage words are the memo_list words, never the stored values", async () => {
    for (const [stored, word] of [["IN_PROGRESS", "evaluating"], ["MEMO", "writing_memo"], ["INVESTED", "invested"], ["PASSED", "passed"]]) {
      state.memos = [memo({ id: "m", title: "Acme", decision: stored })];
      expect((await call("drop_create", drop())).structuredContent?.stage).toBe(word);
    }
  });

  it("a portfolio company creates nothing and says so", async () => {
    const r = await apply("drop_create", drop({ companyName: "Globex" }));
    expect(r.structuredContent).toMatchObject({ outcome: "in_portfolio", company: { id: "c-active", name: "Globex" } });
    expect(r.structuredContent?.url).toBeUndefined();
    expect(r.content[0].text).toBe("Globex is a portfolio company. Nothing added.");
    expect(state.memos).toHaveLength(0);
  });

  it("an id from Marge's records still catches an unlinked hand-added entry with the same name", async () => {
    state.memos.push(memo({ id: "hand", title: "Initech", addedVia: "hand" }));
    const r = await apply("drop_create", drop({ companyName: "Initech", companyId: "c-dil" }));
    expect(r.structuredContent).toMatchObject({ outcome: "already_in_pipeline", memoId: "hand", stage: "evaluating" });
    expect(state.memos).toHaveLength(1);
  });

  it("bad input is refused with invalid_input: non-Slack deck link, bad key, summary over 600", async () => {
    for (const args of [drop({ deckUrl: "https://example.com/deck.pdf" }), drop({ idempotencyKey: "short" }), drop({ summary: "x".repeat(601) }), drop({ companyName: "  " })]) {
      const r = await call("drop_create", args);
      expect(r.isError).toBe(true);
      expect(code(r)).toBe("invalid_input");
    }
  });
});

describe("drops by people not in Molly (relayed)", () => {
  it("from the team channel: owned by the default owner, Brought by the dropper, rate-limited on the dropper", async () => {
    const dry = await call("drop_create", drop({ droppedByName: "Sam Example" }), GUEST);
    expect((dry.structuredContent as C.DropCreateStructured).preview!.fields).toEqual(
      expect.arrayContaining([{ label: "Owner", after: "the pipeline's default owner" }, { label: "Brought by", after: "Sam Example" }])
    );
    const r = await apply("drop_create", drop({ droppedByName: "Sam Example" }), GUEST);
    expect(r.isError).toBeUndefined();
    expect(state.memos[0]).toMatchObject({ ownerId: "u9", broughtByName: "Sam Example", addedVia: "marge_drop" });
    expect(state.memos[0].createKey).toBe(crypto.createHash("sha256").update(`drop:relay:${GUEST_HASH}:drop-F000AAA`).digest("hex"));
    expect(limiter.checkRateLimit).toHaveBeenCalledWith("marge-write", `relay:${GUEST_HASH}`, 30);
    expect(limiter.checkRateLimit).not.toHaveBeenCalledWith("marge-write", "u9", 30);
  });

  it("a channel member outside the DFS domain is relayed too; not_admin and not_approved as well", async () => {
    expect((await call("drop_create", drop({ droppedByName: "Sam Example" }), { sub: "g-ext", email: "ext@other.test" })).isError).toBeUndefined();
    state.users.push({ id: "u5", email: "founder@example.com", name: "F", googleId: "g-5", roles: ["FOUNDER"], status: "APPROVED" });
    state.users.push({ id: "u6", email: "pending@example.com", name: "P", googleId: "g-6", roles: ["ADMIN"], status: "PENDING" });
    expect((await call("drop_create", drop({ droppedByName: "Sam Example" }), { sub: "g-5", email: "founder@example.com" })).isError).toBeUndefined();
    expect((await call("drop_create", drop({ droppedByName: "Sam Example" }), { sub: "g-6", email: "pending@example.com" })).isError).toBeUndefined();
  });

  it("without droppedByName: name_required, nothing written", async () => {
    const r = await apply("drop_create", drop(), GUEST);
    expect(code(r)).toBe("name_required");
    expect(state.memos).toHaveLength(0);
  });

  it("only from the team channel: a DM drop is refused as today", async () => {
    const r = await call("drop_create", drop({ droppedByName: "Sam Example" }), { ...GUEST, ctx: "private" });
    expect(r.content[0].text).toBe("Molly doesn't know your Google account. Sign in to molly.dfs.vc with Google once.");
    expect(code(r)).toBe("unknown_user");
  });

  it("only the two drop tools: any other tool is refused exactly as today (no code)", async () => {
    const r = await call("board_cards", {}, GUEST);
    expect(r.content[0].text).toBe("Molly doesn't know your Google account. Sign in to molly.dfs.vc with Google once.");
    expect(r.structuredContent).toBeUndefined();
  });

  it("identity_conflict is never relayed", async () => {
    state.users.push({ id: "u7", email: "guest@example.com", name: "G", googleId: "g-other", roles: ["ADMIN"], status: "APPROVED" });
    const r = await call("drop_create", drop({ droppedByName: "Sam Example" }), GUEST);
    expect(code(r)).toBe("identity_conflict");
    expect(state.writes).toBe(0);
  });

  it("no usable default owner: no_pipeline_owner (unset, unknown, not an admin, not approved)", async () => {
    const cases: [string | undefined, Row[]][] = [
      [undefined, [SAM, OWNER]],
      ["nobody@example.com", [SAM, OWNER]],
      ["owner@example.com", [SAM, { ...OWNER, roles: ["FOUNDER"] }]],
      ["owner@example.com", [SAM, { ...OWNER, status: "REJECTED" }]],
    ];
    for (const [env, users] of cases) {
      if (env === undefined) delete process.env.PIPELINE_DEFAULT_OWNER;
      else process.env.PIPELINE_DEFAULT_OWNER = env;
      state.users = users;
      const r = await call("drop_create", drop({ droppedByName: "Sam Example" }), GUEST);
      expect(code(r), String(env)).toBe("no_pipeline_owner");
      expect(r.content[0].text).toBe(C.DROP_SENTENCES.noPipelineOwner);
    }
    expect(state.writes).toBe(0);
  });
});

describe("close names (WS184)", () => {
  const acme = () => memo({ id: "acme", title: "Acme", decision: "LATER", version: 2 });
  const proto = (over: Row = {}) => drop({ companyName: "Acme Protocol", ...over });

  it("without closeCheck an old Marge is unchanged: Acme Protocol beside Acme is created", async () => {
    state.memos.push(acme());
    const r = await apply("drop_create", proto());
    expect(r.structuredContent).toMatchObject({ outcome: "created", memoId: "new2" });
    expect(r.structuredContent?.possibleMatches).toBeUndefined();
    expect(state.memos).toHaveLength(2);
  });

  it("with closeCheck: possible_match with Acme's stage and link, nothing added, no top-level memoId or url", async () => {
    state.memos.push(acme());
    const dry = await call("drop_create", proto({ closeCheck: true }));
    const ds = dry.structuredContent as C.DropCreateStructured;
    expect(ds.outcome).toBe("possible_match");
    expect(ds.possibleMatches).toEqual([{ memoId: "acme", name: "Acme", stage: "later", url: "https://molly.dfs.vc/admin/memos/acme" }]);
    expect(ds.preview!.fields).toContainEqual({ label: "Result", after: C.DROP_SENTENCES.possibleMatch("Acme Protocol", "Acme (Later)") });
    expect(ds.preview!.warnings.join(" ")).toContain("Acme (Later)");
    const r = await apply("drop_create", proto({ closeCheck: true }));
    const s = r.structuredContent as C.DropCreateStructured;
    expect(s).toMatchObject({ outcome: "possible_match", possibleMatches: [{ memoId: "acme", name: "Acme", stage: "later" }], duplicate: false });
    expect(s.memoId).toBeUndefined();
    expect(s.url).toBeUndefined();
    expect(r.content[0].text).toBe("Acme Protocol may already be in the pipeline as Acme (Later). Nothing added: ask the dropper if it's the same company.");
    expect(state.memos).toHaveLength(1);
    expect(state.writes).toBe(0);
  });

  it("follow-up with notSameAs adds Acme Protocol to Evaluating; with sameAs adds nothing and marks Acme dropped again", async () => {
    state.memos.push(acme());
    const created = await apply("drop_create", proto({ closeCheck: true, notSameAs: ["acme"] }));
    expect(created.structuredContent).toMatchObject({ outcome: "created", memoId: "new2" });
    expect(state.memos[1]).toMatchObject({ title: "Acme Protocol", decision: "IN_PROGRESS", visibility: "TEAM" });

    state.memos = [acme()];
    const same = await apply("drop_create", proto({ closeCheck: true, sameAs: "acme", idempotencyKey: "drop-F000BBB" }));
    expect(same.structuredContent).toMatchObject({ outcome: "already_in_pipeline", memoId: "acme", stage: "later", url: "https://molly.dfs.vc/admin/memos/acme" });
    expect(state.memos).toHaveLength(1);
    expect(state.memos[0].lastDroppedAt).toBeInstanceOf(Date);
    expect(state.memos[0]).toMatchObject({ version: 2, updatedAt: old });
  });

  it("an exact name (spaces, hyphens, accents ignored) is already_in_pipeline with or without closeCheck", async () => {
    state.memos.push(memo({ id: "ax", title: "Acme X", decision: "PASSED" }));
    for (const [companyName, closeCheck] of [["AcmeX", undefined], ["Acme-X", true], ["ACMÉ X", true]] as const) {
      const r = await call("drop_create", drop({ companyName, ...(closeCheck ? { closeCheck } : {}) }));
      expect(r.structuredContent, companyName).toMatchObject({ outcome: "already_in_pipeline", memoId: "ax", stage: "passed" });
    }
  });

  it("a retry of a key that already created an entry returns it, never as a possible match", async () => {
    state.memos.push(acme());
    const first = await apply("drop_create", proto({ closeCheck: true, notSameAs: ["acme"] }));
    expect(first.structuredContent).toMatchObject({ outcome: "created", memoId: "new2" });
    const retry = await apply("drop_create", proto({ closeCheck: true }));
    expect(retry.structuredContent).toMatchObject({ outcome: "created", memoId: "new2", duplicate: true });
    expect(retry.structuredContent?.possibleMatches).toBeUndefined();
    expect(state.memos).toHaveLength(2);
  });

  it("never a private memo, relayed or not", async () => {
    state.memos.push(memo({ id: "mine", title: "Acme", visibility: "PRIVATE", ownerId: "u1" }));
    state.memos.push(memo({ id: "owners", title: "Acme Labs", visibility: "PRIVATE", ownerId: "u9" }));
    for (const who of [{}, GUEST]) {
      const r = await call("drop_create", proto({ closeCheck: true, droppedByName: "Sam Example" }), who);
      expect(r.structuredContent, JSON.stringify(who)).toMatchObject({ outcome: "created" });
      expect(JSON.stringify(r)).not.toMatch(/"mine"|"owners"/);
    }
  });

  it("relayed droppers: possible_match, sameAs and notSameAs work under the relay rules and the dropper's rate limit", async () => {
    state.memos.push(acme());
    const ask = await apply("drop_create", proto({ closeCheck: true, droppedByName: "Sam Example" }), GUEST);
    expect(ask.structuredContent).toMatchObject({ outcome: "possible_match", possibleMatches: [{ memoId: "acme" }] });
    const same = await apply("drop_create", proto({ closeCheck: true, sameAs: "acme", droppedByName: "Sam Example" }), GUEST);
    expect(same.structuredContent).toMatchObject({ outcome: "already_in_pipeline", memoId: "acme" });
    expect(state.memos[0].lastDroppedAt).toBeInstanceOf(Date);
    const different = await apply("drop_create", proto({ closeCheck: true, notSameAs: ["acme"], droppedByName: "Sam Example", idempotencyKey: "drop-F000CCC" }), GUEST);
    expect(different.structuredContent).toMatchObject({ outcome: "created" });
    expect(state.memos[1]).toMatchObject({ ownerId: "u9", broughtByName: "Sam Example", title: "Acme Protocol" });
    expect(limiter.checkRateLimit).toHaveBeenCalledWith("marge-write", `relay:${GUEST_HASH}`, 30);
    expect(limiter.checkRateLimit).not.toHaveBeenCalledWith("marge-write", "u9", 30);
    // Still only from the team channel, and still needs droppedByName.
    expect(code(await apply("drop_create", proto({ closeCheck: true, sameAs: "acme" }), GUEST))).toBe("name_required");
    const dm = await call("drop_create", proto({ closeCheck: true, sameAs: "acme", droppedByName: "Sam Example" }), { ...GUEST, ctx: "private" });
    expect(code(dm)).toBe("unknown_user");
  });

  it("a bad sameAs is invalid_input with the plan's sentence; notSameAs is capped at 10", async () => {
    state.memos.push(memo({ id: "mine", title: "Acme", visibility: "PRIVATE", ownerId: "u1" }));
    const bad = await call("drop_create", proto({ sameAs: "mine" }));
    expect(code(bad)).toBe("invalid_input");
    expect(bad.content[0].text).toBe("That Pipeline entry isn't available.");
    const ten = await call("drop_create", proto({ closeCheck: true, notSameAs: Array.from({ length: 10 }, (_, i) => `id${i}`) }));
    expect(ten.isError).toBeUndefined();
    // The zod schema is only an outer cap (20); Molly's own hard limit of 10 answers invalid_input with the code.
    expect(C.dropCreateInput.safeParse(proto({ notSameAs: Array.from({ length: 20 }, (_, i) => `id${i}`) })).success).toBe(true);
    expect(C.dropCreateInput.safeParse(proto({ notSameAs: Array.from({ length: 21 }, (_, i) => `id${i}`) })).success).toBe(false);
    const eleven = await call("drop_create", proto({ closeCheck: true, notSameAs: Array.from({ length: 11 }, (_, i) => `id${i}`) }));
    expect(eleven.isError).toBe(true);
    expect(code(eleven)).toBe("invalid_input");
    expect(eleven.content[0].text).toContain("notSameAs");
    expect(state.writes).toBe(0);
  });

  it("no email in any close-name response", async () => {
    state.memos.push(acme());
    await call("drop_create", proto({ closeCheck: true, droppedByName: "Sam Example" }), GUEST);
    await apply("drop_create", proto({ closeCheck: true, droppedByName: "Sam Example" }), GUEST);
    await apply("drop_create", proto({ closeCheck: true, sameAs: "acme" }));
    for (const raw of responses) expect(raw).not.toMatch(/[A-Za-z0-9._-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/);
  });
});

describe("drop_withdraw", () => {
  const key = { idempotencyKey: "drop-F000AAA" };
  const created = async () => {
    await apply("drop_create", drop());
    return state.memos[0];
  };

  it("an untouched drop: dry run previews, apply archives and audits", async () => {
    const m = await created();
    const dry = await call("drop_withdraw", key);
    expect(dry.structuredContent).toMatchObject({ memoId: m.id, preview: { action: "Take back drop" } });
    expect(m.archivedAt).toBeNull();
    const r = await apply("drop_withdraw", key);
    expect(r.structuredContent).toEqual({ memoId: m.id, withdrawn: true });
    expect(m.archivedAt).toBeInstanceOf(Date);
    expect(audit.logAdminAction.mock.calls.map((c) => c[1])).toContain("PIPELINE_WITHDRAWN");
  });

  it("refused with touched after a stage move, a details edit, a section save, a share link, or once archived", async () => {
    const touches: ((m: Row) => void)[] = [
      (m) => Object.assign(m, { decision: "MEMO", version: 2 }),
      (m) => Object.assign(m, { notes: "edited", version: 2 }),
      (m) => (m.sections[0].version = 2),
      (m) => (m.shareLinks = [{ id: "s1" }]),
      (m) => (m.archivedAt = new Date()),
    ];
    for (const touch of touches) {
      state.memos = [];
      const m = await created();
      touch(m);
      const r = await apply("drop_withdraw", key);
      expect(code(r)).toBe("touched");
      expect(r.content[0].text).toBe(C.DROP_SENTENCES.touched);
    }
  });

  it("nothing_to_withdraw: unknown key, a drop that matched an existing entry, or another person's key", async () => {
    expect(code(await call("drop_withdraw", key))).toBe("nothing_to_withdraw");
    state.memos.push(memo({ id: "later", title: "Acme", decision: "LATER" }));
    await apply("drop_create", drop());
    expect(code(await apply("drop_withdraw", key))).toBe("nothing_to_withdraw");
    state.memos = [];
    await created();
    state.users.push({ id: "u3", email: "other@example.com", name: "Other", googleId: "g-3", roles: ["ADMIN"], status: "APPROVED" });
    expect(code(await apply("drop_withdraw", key, { sub: "g-3", email: "other@example.com" }))).toBe("nothing_to_withdraw");
    expect(state.memos[0].archivedAt).toBeNull();
  });

  it("a relayed dropper can take back their own drop", async () => {
    await apply("drop_create", drop({ droppedByName: "Sam Example" }), GUEST);
    const r = await apply("drop_withdraw", key, GUEST);
    expect(r.structuredContent).toMatchObject({ withdrawn: true });
  });
});

describe("guards", () => {
  it("drops.ts never creates a memo directly, moves a stage or changes visibility", async () => {
    const src = (await import("node:fs")).readFileSync("src/lib/marge-tools/drops.ts", "utf8");
    for (const banned of ["createMemo", "setMemoDecision", "setMemoVisibility", "importMemo", "transferMemoOwner"]) {
      expect(src, banned).not.toMatch(new RegExp(`\\b${banned}\\b`));
    }
  });

  it("the outcome words are pinned, in order, so Marge's mirror can be compared (WS184)", () => {
    expect(C.DROP_OUTCOMES).toEqual(["created", "already_in_pipeline", "in_portfolio", "possible_match"]);
  });

  it("the contract file imports only zod, so Marge can copy it", async () => {
    const src = (await import("node:fs")).readFileSync("src/lib/marge-tools/drop-contract.ts", "utf8");
    const imports = [...src.matchAll(/^import .* from "([^"]+)";$/gm)].map((m) => m[1]);
    expect(imports).toEqual(["zod"]);
  });

  it("no email address in any response, text or structured", async () => {
    state.memos.push(memo({ id: "later", title: "Example Labs", decision: "LATER" }));
    await call("drop_create", drop({ droppedByName: "Sam Example" }), GUEST);
    await apply("drop_create", drop({ droppedByName: "Sam Example" }), GUEST);
    await apply("drop_create", drop({ companyName: "Example Labs", idempotencyKey: "drop-F000BBB" }));
    await apply("drop_create", drop({ companyName: "Globex", idempotencyKey: "drop-F000CCC" }));
    await call("drop_withdraw", { idempotencyKey: "drop-F000AAA" }, GUEST);
    await apply("drop_withdraw", { idempotencyKey: "drop-F000AAA" }, GUEST);
    delete process.env.PIPELINE_DEFAULT_OWNER;
    await call("drop_create", drop({ droppedByName: "Sam Example" }), GUEST);
    expect(responses.length).toBeGreaterThan(5);
    for (const raw of responses) expect(raw).not.toMatch(/[A-Za-z0-9._-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/);
    expect(JSON.stringify(audit.logAdminAction.mock.calls.map((c) => c[2]))).not.toContain("Sam Example");
  });
});
