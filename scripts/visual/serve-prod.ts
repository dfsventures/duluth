// Local visual-check toolkit: run the PRODUCTION version of Molly on this Mac, for hands-on checks
// (Part 51: the editing checks after the Next.js 15 / React 19 move). Run: npm run serve:local-prod
//
// Builds (`next build`), starts `next start` on port 3780 against the local database molly_local
// with the toolkit's local-only settings (env.ts: no email, storage, AI, Slack, Google, Granola or
// Marge; nothing can be sent or uploaded), then opens a browser window already signed in as the
// seeded admin "Sam Admin". Close the window (or press Ctrl-C) to stop the server.
// Options: --no-build (reuse the last build), --as founder (sign in as a seeded founder instead),
// --smoke (no window: run the scripted checks in smoke-editing.ts headless, print the results and
// any console or server warnings, then stop; writes a draft update, a memo edit and a comment to molly_local).
// Playwright lives outside the repo (see README.md); the database must be filled by setup.ts first.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { LOCAL_AUTH_SECRET, applyLocalEnv, localEnv } from "./env";

applyLocalEnv(); // sets the local env and enforces the molly_local guard

const REPO = process.cwd(); // run from the repo root
const PORT = 3780;
const URL_BASE = `http://localhost:${PORT}`;
const PLAYWRIGHT_DIR = path.join(os.homedir(), ".cache", "molly-visual");
const COOKIE_NAME = "authjs.session-token"; // Auth.js v5, plain http; the cookie name is also the JWT salt
const FOUNDER_EMAIL = "jane@acme-robotics.example.com"; // the seeded founder shoot.ts uses (setup.ts)

const smoke = process.argv.includes("--smoke");
const serverLog: string[] = [];
const asFounder =process.argv.includes("--as") && process.argv[process.argv.indexOf("--as") + 1] === "founder";
const env: NodeJS.ProcessEnv = {
  ...process.env,
  ...localEnv,
  NODE_ENV: "production",
  NEXTAUTH_URL: URL_BASE,
  AUTH_URL: URL_BASE,
};

let server: ChildProcess | null = null;

function stop(code = 0): never {
  if (server?.pid) {
    try {
      process.kill(-server.pid, "SIGTERM");
    } catch {
      /* already gone */
    }
  }
  console.log("Stopped the server.");
  process.exit(code);
}

async function answers(): Promise<boolean> {
  try {
    await fetch(`${URL_BASE}/login`, { redirect: "manual", signal: AbortSignal.timeout(5000) });
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const req = createRequire(path.join(PLAYWRIGHT_DIR, "package.json"));
  let chromium: any;
  try {
    chromium = req("playwright").chromium;
  } catch {
    console.error(`Playwright is not installed in ${PLAYWRIGHT_DIR}. See scripts/visual/README.md.`);
    process.exit(1);
  }

  const email = asFounder ? FOUNDER_EMAIL : "sam@example.com";
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient({ log: ["error"] });
  const user = await db.user
    .findUnique({ where: { email }, select: { id: true, email: true, name: true, roles: true } })
    .finally(() => db.$disconnect());
  if (!user) {
    console.error(`${email} was not found in molly_local. Run: npx tsx scripts/visual/setup.ts`);
    process.exit(1);
  }

  if (await answers()) {
    console.error(`Something already answers on port ${PORT}. Stop it first.`);
    process.exit(1);
  }

  if (!process.argv.includes("--no-build")) {
    console.log("Building the production version (next build, about 2 minutes) ...");
    const build = spawnSync("npx", ["next", "build"], { cwd: REPO, env, stdio: "inherit" });
    if (build.status !== 0) {
      console.error("next build failed (see above). Nothing was started.");
      process.exit(1);
    }
  }

  console.log(`Starting the production server on ${URL_BASE} (local database molly_local) ...`);
  server = spawn("npx", ["next", "start", "-p", String(PORT)], {
    cwd: REPO,
    env,
    stdio: smoke ? ["ignore", "pipe", "pipe"] : "inherit",
    detached: true,
  });
  if (smoke) {
    for (const s of [server.stdout, server.stderr]) {
      s?.on("data", (d: Buffer) => {
        for (const line of d.toString().split("\n")) if (line.trim()) serverLog.push(line);
      });
    }
  }
  server.on("exit", (code) => {
    console.error(`The server stopped (exit ${code}).`);
    process.exit(1);
  });
  process.on("SIGINT", () => stop(0));
  const deadline = Date.now() + 60_000;
  while (!(await answers())) {
    if (Date.now() > deadline) {
      console.error("The server did not answer within a minute.");
      stop(1);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }

  const { encode } = await import("next-auth/jwt");
  const token = await encode({
    token: { id: user.id, sub: user.id, email: user.email, name: user.name, roles: user.roles, status: "APPROVED" },
    secret: LOCAL_AUTH_SECRET,
    salt: COOKIE_NAME,
    maxAge: 8 * 60 * 60,
  });

  if (smoke) {
    const db2 = new PrismaClient({ log: ["error"] });
    const ids = await (async () => {
      const company = await db2.company.findFirst({ where: { name: "Acme Robotics" }, select: { id: true } });
      const fund = await db2.fund.findFirst({ select: { id: true } });
      const memo = await db2.memo.findFirst({ select: { id: true } });
      const sent = await db2.update.findFirst({ where: { status: "SENT" }, select: { id: true }, orderBy: { sentAt: "desc" } });
      if (!company) throw new Error("Acme Robotics not found in molly_local; run setup.ts");
      return { companyId: company.id, fundId: fund?.id ?? null, memoId: memo?.id ?? null, sentUpdateId: sent?.id ?? null };
    })().finally(() => db2.$disconnect());
    const { runSmoke } = await import("./smoke-editing");
    const { results, consoleLines } = await runSmoke({ chromium, base: URL_BASE, cookie: { name: COOKIE_NAME, value: token }, ids });
    console.log("\nSmoke results:");
    for (const r of results) console.log(`  ${r.ok ? "PASS" : "FAIL"}  ${r.step}${r.note ? ` — ${r.note}` : ""}`);
    console.log(`\nBrowser console warnings/errors (${consoleLines.length}):`);
    for (const l of consoleLines) console.log(`  ${l}`);
    const warn = /warn|error|hydrat|ref\b|did not match|failed/i;
    const flagged = serverLog.filter((l) => warn.test(l));
    console.log(`\nServer log lines mentioning warn/error/hydration/ref/failed (${flagged.length} of ${serverLog.length}):`);
    for (const l of flagged) console.log(`  ${l}`);
    server?.removeAllListeners("exit");
    stop(results.every((r) => r.ok) ? 0 : 1);
  }

  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({ viewport: null });
  await context.addCookies([{ name: COOKIE_NAME, value: token, url: URL_BASE, httpOnly: true, sameSite: "Lax" }]);
  const page = await context.newPage();
  await page.goto(`${URL_BASE}${asFounder ? "/updates/new" : "/admin/companies"}`);
  console.log(
    `\nMolly (production build, local only) is at ${URL_BASE}\n` +
      `Signed in as ${user.name} (${user.email}), a placeholder account from setup.ts.\n` +
      `Placeholder accounts have no passwords: use --as founder for Jane Founder (${FOUNDER_EMAIL}),\n` +
      `otherwise you are Sam Admin (sam@example.com). Email, storage and AI are off: nothing leaves this Mac.\n` +
      `Close the browser window (or press Ctrl-C here) to stop the server.`
  );
  browser.on("disconnected", () => stop(0));
}

main().catch((err) => {
  console.error(err);
  stop(1);
});
