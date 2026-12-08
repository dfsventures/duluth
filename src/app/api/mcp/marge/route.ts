export const dynamic = "force-dynamic";
export const maxDuration = 30;

import { margeMcpMode, verifyAssertion, claimJti, resolvePrincipal, resolvePipelineOwner, relayEmailHash } from "@/lib/marge-auth";
import { margeHandler, auditDenied, MARGE_MEMO_MAX_BODY, type MargeCall } from "@/lib/marge-tools/server";
import {
  MARGE_TOOLS,
  isMemoToolName,
  isPortcoToolName,
  isCompanyToolName,
  isDropToolName,
  margeDropToolsMode,
  margeMemoToolsEnabled,
  margePortcoToolsEnabled,
} from "@/lib/marge-tools/tiers";
import { DROP_SENTENCES } from "@/lib/marge-tools/drop-contract";
import { SITE_HOST } from "@/lib/org";

// Part 39 (WS123). Public in route-access.ts for exactly this path; the signed assertion is the
// real gate. Order matters: the kill switch, then the body size, then the signature, and only
// then (for tools/call) any database access.

const MAX_BODY = 64_000;
// Part 40 (WS129, JC-MM-F): a full memo travels in one call (twice: preview, then apply), so with
// memo tools on the ceiling is 400,000 characters. With MARGE_MEMO_TOOLS unset it stays 64,000: no
// tool that could use more exists then, and the limit unsigned traffic can hit does not change.
// Part 45 (F157): the same ceiling when the founder-update tools are on (a 40,000-character update can pass 64 KB as JSON).
const maxBody = () => (margeMemoToolsEnabled() || margePortcoToolsEnabled() ? MARGE_MEMO_MAX_BODY : MAX_BODY);

const PRINCIPAL_MESSAGES = {
  unknown_user: `Molly doesn't know your Google account. Sign in to ${SITE_HOST} with Google once.`,
  identity_conflict: "Molly can't match your Google account to your Molly user. Ask an admin to check it.",
  not_admin: "You don't have admin access in Molly.",
  not_approved: "You don't have admin access in Molly.",
  domain: "You don't have admin access in Molly.",
} as const;

/** JSON-RPC form of a tool error, so Marge can show the sentence as-is. Drop tools (WS182) also get a code. */
function toolErrorResponse(body: unknown, text: string, code?: string) {
  const id = (body as { id?: unknown })?.id ?? null;
  const result = { content: [{ type: "text", text }], ...(code ? { structuredContent: { error: { code } } } : {}), isError: true };
  return Response.json({ jsonrpc: "2.0", id, result });
}

export async function POST(req: Request) {
  if (margeMcpMode() === "off") return Response.json({ error: "Not found" }, { status: 404 });

  const raw = await req.text();
  if (raw.length > maxBody()) return Response.json({ error: "Too large" }, { status: 413 });

  const v = await verifyAssertion(req.headers.get("authorization")); // no DB access before this line
  if (!v.ok) return Response.json({ error: "Unauthorized" }, { status: 401 });

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }
  if (Array.isArray(body)) return Response.json({ error: "Batch not supported" }, { status: 400 }); // JC-MG-A

  let extra: MargeCall | undefined;
  if ((body as { method?: unknown })?.method === "tools/call") {
    if (!(await claimJti(v.claims))) return Response.json({ error: "Unauthorized" }, { status: 401 });
    const who = await resolvePrincipal(v.claims);
    if (!who.ok) {
      const name = (body as { params?: { name?: unknown } })?.params?.name;
      const drop = isDropToolName(name);
      const tool =
        typeof name === "string" && (name in MARGE_TOOLS || isMemoToolName(name) || isPortcoToolName(name) || isCompanyToolName(name) || drop) ? name : "unknown";
      // B-173 rev 3 (WS182.2, JC-PL-K): with MARGE_DROP_TOOLS=everyone, a drop by someone not in Molly, from
      // the team channel, runs as a relayed call owned by the configured default owner. Every other tool,
      // context or reason (identity_conflict included) is refused exactly as before.
      if (drop && margeDropToolsMode() === "everyone" && v.claims.ctx === "team" && who.reason !== "identity_conflict") {
        const owner = await resolvePipelineOwner();
        if (!owner) {
          await auditDenied({ email: v.claims.email }, v.claims, tool, "no_pipeline_owner");
          return toolErrorResponse(body, DROP_SENTENCES.noPipelineOwner, "no_pipeline_owner");
        }
        extra = { claims: v.claims, principal: owner, relay: { emailHash: relayEmailHash(v.claims.email) } };
      } else {
        await auditDenied({ email: v.claims.email }, v.claims, tool, who.reason);
        return toolErrorResponse(body, PRINCIPAL_MESSAGES[who.reason], drop ? who.reason : undefined);
      }
    } else {
      extra = { claims: v.claims, principal: who.user };
    }
  }

  return margeHandler.fetch(new Request(req.url, { method: "POST", headers: req.headers, body: raw }), {
    authInfo: { token: "", clientId: "marge", scopes: [v.claims.scope], extra },
    parsedBody: body,
  });
}

export async function GET() {
  return Response.json({ error: "Method not allowed" }, { status: 405 });
}
