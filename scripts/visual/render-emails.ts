// B-429: writes the real HTML of every email type to a folder, for screenshots.
// Run through `npm run shoot:mock -- emails` (shoot-mock.cjs calls this with tsx).
// Nothing is sent: fetch is replaced before the email module loads, so the Resend
// SDK hands its request to us instead of the network. Placeholder data only.
//
// Also renders the same emails with the pre-B-429 email.ts (from git) and compares
// the visible words, so a wording change cannot slip in unnoticed.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const OLD_REF = "ca8921c"; // last commit before the B-429 build

const out = path.resolve(process.argv[2] || ".visual/emails");
const repo = process.cwd();
if (!out.startsWith(repo + path.sep)) {
  console.error(`Output must be inside the repo; got ${out}`);
  process.exit(2);
}
fs.mkdirSync(out, { recursive: true });

// Images resolve from the local public/ folder, so the shots need no server.
process.env.NEXTAUTH_URL = "file://" + path.join(repo, "public");
process.env.BROADCAST_COPY_EMAIL = "copy@example.com";
process.env.RESEND_API_KEY = "re_local_render_only";

let captured: string[] = [];
globalThis.fetch = (async (_url: unknown, init?: { body?: unknown }) => {
  const body = JSON.parse(String(init?.body ?? "{}"));
  const list = Array.isArray(body) ? body : [body];
  captured = list.map((m: { html: string }) => m.html);
  const data = Array.isArray(body) ? { data: list.map((_, i) => ({ id: `local-${i}` })), errors: [] } : { id: "local" };
  return new Response(JSON.stringify(data), { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;

function visibleText(html: string): string {
  return html
    .replace(/<head>[\s\S]*?<\/head>/i, "")
    .replace(/<div style="display:none;[^"]*">[\s\S]*?<\/div>/, "") // the new preheader
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&mdash;/g, "—")
    .replace(/&middot;/g, "·")
    .replace(/&rsquo;/g, "’")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

async function renderAll(modPath: string) {
  const mod = await import(modPath);
  const { EMAIL_SAMPLES } = await import("../../src/lib/__tests__/fixtures/email-samples");
  const result = new Map<string, string>();
  for (const s of EMAIL_SAMPLES) {
    captured = [];
    await s.send(mod);
    if (!captured[0]) throw new Error(`${s.name}: nothing was sent`);
    result.set(s.name, captured[0]);
  }
  return result;
}

(async () => {
  const fresh = await renderAll("../../src/lib/email");
  const sizes: string[] = [];
  for (const [name, html] of fresh) {
    fs.writeFileSync(path.join(out, `${name}.html`), html);
    sizes.push(`${name}\t${Buffer.byteLength(html, "utf8")} bytes`);
  }
  fs.writeFileSync(path.join(out, "sizes.txt"), sizes.join("\n") + "\n");

  // The old module, from git, next to the real one so its "@/..." imports resolve the same way.
  const oldFile = path.join(repo, "src", "lib", `.email-before-b429.tmp.ts`);
  fs.writeFileSync(oldFile, execFileSync("git", ["show", `${OLD_REF}:src/lib/email.ts`], { encoding: "utf8" }));
  try {
    const before = await renderAll("../../src/lib/.email-before-b429.tmp");
    const report: string[] = [];
    for (const [name, html] of fresh) {
      const a = visibleText(before.get(name) ?? "");
      const b = visibleText(html);
      report.push(a === b ? `same words: ${name}` : `DIFFERENT WORDS: ${name}\n  before: ${a}\n  after:  ${b}`);
    }
    fs.writeFileSync(path.join(out, "wording-check.txt"), report.join("\n") + "\n");
    console.log(report.filter((l) => l.startsWith("DIFF")).length ? "Wording differs; see wording-check.txt" : "Wording identical in every email.");
  } finally {
    fs.rmSync(oldFile, { force: true });
  }
  console.log(`${fresh.size} emails written to ${out}`);
})();
