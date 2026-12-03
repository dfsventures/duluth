/**
 * Backfill (B-173 rev 3, WS180.5): give older memos a "time in stage" where the audit log knows it.
 * For each memo with a stage and no `decisionAt`: the newest MEMO_DECISION_CHANGED audit row for it
 * whose `to` equals its current stage sets `decisionAt` to that row's time. The rest stay empty
 * (the board then shows no time rather than a wrong one). Prints counts only, never names.
 *
 * Dry run by default: it only reads. `--write` is for Joseph.
 *
 * DATABASE: takes DATABASE_URL from the shell for this run and refuses to run without it (dry run
 * included). It never falls back to a .env file.
 *
 * Usage:
 *   DATABASE_URL="<prod url>" npx tsx scripts/backfill-memo-decision-at.ts           # dry run
 *   DATABASE_URL="<prod url>" npx tsx scripts/backfill-memo-decision-at.ts --write   # writes
 *
 * Re-running is safe: memos that already have a time are out of scope. `updatedAt` and `version` are kept.
 */
import { decisionAtFromAudit } from "@/lib/pipeline";

// Read BEFORE anything can load Prisma: the client auto-loads a local .env.
const EXPLICIT_DATABASE_URL = process.env.DATABASE_URL;

let dbHandle: { $disconnect: () => Promise<void> } | undefined;

async function main() {
  const write = process.argv.slice(2).includes("--write");
  if (!EXPLICIT_DATABASE_URL) {
    console.error("HARD FAIL: DATABASE_URL must be set explicitly in the shell for this run (no ambient fallback, no .env).");
    process.exit(1);
  }
  process.env.DATABASE_URL = EXPLICIT_DATABASE_URL;
  const { db } = await import("@/lib/db");
  dbHandle = db;

  const memos = await db.memo.findMany({
    where: { decision: { not: null }, decisionAt: null },
    select: { id: true, decision: true, updatedAt: true },
  });
  const rows = memos.length
    ? await db.auditLog.findMany({
        where: { action: "MEMO_DECISION_CHANGED", targetId: { in: memos.map((m) => m.id) } },
        select: { targetId: true, metadata: true, createdAt: true },
      })
    : [];

  const found = memos.map((m) => ({ memo: m, at: decisionAtFromAudit(m, rows) })).filter((x) => x.at);
  console.log(`Memos with a stage and no stage time: ${memos.length}`);
  console.log(`  time found in the audit log:        ${found.length}`);
  console.log(`  left empty (no matching audit row): ${memos.length - found.length}`);

  if (!write) {
    console.log("\nDry run: nothing written. Add --write to set these times.");
    return;
  }
  let written = 0;
  for (const { memo, at } of found) {
    // Keep updatedAt (filing, not editing) and only fill an empty time.
    const r = await db.memo.updateMany({ where: { id: memo.id, decisionAt: null }, data: { decisionAt: at!, updatedAt: memo.updatedAt } });
    written += r.count;
  }
  console.log(`\nWritten: ${written}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await dbHandle?.$disconnect();
  });
