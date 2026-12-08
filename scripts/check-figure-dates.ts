/**
 * B-370 diagnosis, READ-ONLY. Lists the test figures (value exactly 123) added in the last 5 days, with
 * their stored date, when they were written, the update they belong to (period printed exactly, with its
 * character codes) and the audit rows for those updates. Never prints other figures, titles or bodies.
 *
 * DATABASE: takes DATABASE_URL from the shell for this run and refuses to run without it. Prints the
 * host and database name first. It never writes.
 *
 * Usage:
 *   DATABASE_URL="<prod url>" npx tsx scripts/check-figure-dates.ts
 */
const EXPLICIT_DATABASE_URL = process.env.DATABASE_URL;

let dbHandle: { $disconnect: () => Promise<void> } | undefined;

async function main() {
  if (!EXPLICIT_DATABASE_URL) {
    console.error("HARD FAIL: DATABASE_URL must be set explicitly in the shell for this run.");
    process.exit(1);
  }
  const u = new URL(EXPLICIT_DATABASE_URL);
  console.log(`Database: host ${u.hostname}, name ${u.pathname.replace(/^\//, "")}`);
  process.env.DATABASE_URL = EXPLICIT_DATABASE_URL;
  const { db } = await import("@/lib/db");
  dbHandle = db;

  const since = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000);
  const values = await db.metricValue.findMany({
    where: { value: 123, createdAt: { gte: since } },
    orderBy: { createdAt: "asc" },
    select: {
      id: true, date: true, createdAt: true, updateId: true, enteredById: true, via: true, origin: true,
      metricDefinitionId: true,
      update: { select: { id: true, period: true, status: true, source: true, createdAt: true, updatedAt: true } },
    },
  });
  console.log(`\n${values.length} figure(s) with value 123 since ${since.toISOString()}:`);
  for (const v of values) {
    const p = v.update?.period ?? null;
    console.log(JSON.stringify({
      valueId: v.id,
      metricDefinitionId: v.metricDefinitionId,
      date: v.date.toISOString(),
      createdAt: v.createdAt.toISOString(),
      updateId: v.updateId,
      enteredBy: v.enteredById ? "set" : null,
      via: v.via,
      origin: v.origin,
      update: v.update
        ? { status: v.update.status, source: v.update.source, createdAt: v.update.createdAt.toISOString(), updatedAt: v.update.updatedAt.toISOString(), period: p, periodCodes: p ? Array.from(p).map((c) => c.charCodeAt(0)) : null }
        : null,
    }));
  }

  const updateIds = values.map((v) => v.updateId).filter((x): x is string => !!x);
  const audits = await db.auditLog.findMany({
    where: {
      createdAt: { gte: since },
      OR: [
        { action: { in: ["UPDATE_CREATED", "UPDATE_EDITED", "UPDATE_PUBLISHED", "METRIC_VALUE_DELETED"] }, targetId: { in: updateIds } },
        { action: "UPDATE_CREATED" },
      ],
    },
    orderBy: { createdAt: "asc" },
    select: { action: true, targetId: true, metadata: true, createdAt: true },
  });
  console.log(`\n${audits.length} audit row(s) (update created/edited/published since then; ids and counts only):`);
  for (const a of audits) console.log(JSON.stringify({ at: a.createdAt.toISOString(), action: a.action, targetId: a.targetId, metadata: a.metadata }));

  // Round 2: the test updates from those audit rows, whatever their figures' values.
  const createdIds = audits.filter((a) => a.action === "UPDATE_CREATED" && a.targetId).map((a) => a.targetId!);
  const defIds = Array.from(new Set(audits.flatMap((a) => ((a.metadata as { definitionIds?: string[] } | null)?.definitionIds ?? []))));
  for (const id of createdIds) {
    const up = await db.update.findUnique({
      where: { id },
      select: { status: true, period: true, createdAt: true, updatedAt: true, metricValues: { select: { id: true, metricDefinitionId: true, date: true, createdAt: true } } },
    });
    console.log(`\nUpdate ${id}: ${up ? "" : "NOT FOUND (deleted)"}`);
    if (up) {
      console.log(JSON.stringify({
        status: up.status, createdAt: up.createdAt.toISOString(), updatedAt: up.updatedAt.toISOString(),
        period: up.period, periodCodes: Array.from(up.period).map((c) => c.charCodeAt(0)),
        figures: up.metricValues.map((v) => ({ id: v.id, metricDefinitionId: v.metricDefinitionId, date: v.date.toISOString(), createdAt: v.createdAt.toISOString() })),
      }));
    }
  }
  for (const id of defIds) {
    const def = await db.metricDefinition.findUnique({ where: { id }, select: { id: true, _count: { select: { values: true } } } });
    const recent = def
      ? await db.metricValue.findMany({ where: { metricDefinitionId: id, createdAt: { gte: since } }, select: { id: true, date: true, createdAt: true, updateId: true } })
      : [];
    console.log(`\nMetric ${id}: ${def ? `exists, ${def._count.values} figure(s) in all` : "NOT FOUND (removed)"}`);
    for (const v of recent) console.log(JSON.stringify({ id: v.id, date: v.date.toISOString(), createdAt: v.createdAt.toISOString(), updateId: v.updateId }));
  }
  const removals = await db.auditLog.findMany({
    where: { createdAt: { gte: since }, action: { in: ["METRIC_DEFINITION_DELETED", "METRIC_VALUE_DELETED"] } },
    orderBy: { createdAt: "asc" },
    select: { action: true, targetId: true, createdAt: true },
  });
  console.log(`\n${removals.length} metric removal audit row(s) since then (ids only):`);
  for (const a of removals) console.log(JSON.stringify({ at: a.createdAt.toISOString(), action: a.action, targetId: a.targetId }));
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => dbHandle?.$disconnect());
