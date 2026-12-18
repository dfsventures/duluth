import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

// Guard coverage: every POST/PUT/PATCH/DELETE handler under src/app/api that
// is company-scoped must use requireCompanyWriteAccess (the VIEWER team role
// is read only), never the read guard requireCompanyAccess. Reads (GET) keep
// requireCompanyAccess. Add an entry to ALLOWED only with a reason.

const API_DIR = path.join(process.cwd(), "src/app/api");
const WRITE_METHODS = ["POST", "PUT", "PATCH", "DELETE"];

// "relative/route.ts METHOD" -> reason. Empty today.
const ALLOWED: Record<string, string> = {};

function routeFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return routeFiles(p);
    return e.name === "route.ts" ? [p] : [];
  });
}

/** Split a route file into { method: handler source } by its exported functions. */
function handlers(src: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /export async function (GET|POST|PUT|PATCH|DELETE)\b/g;
  const marks = [...src.matchAll(re)];
  marks.forEach((m, i) => {
    const end = i + 1 < marks.length ? marks[i + 1].index : src.length;
    out[m[1]] = src.slice(m.index, end);
  });
  return out;
}

const files = routeFiles(API_DIR);

describe("company write routes use the write guard", () => {
  it("finds route files", () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it("no write handler uses the read-only company guard", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const rel = path.relative(API_DIR, file);
      for (const [method, body] of Object.entries(handlers(fs.readFileSync(file, "utf8")))) {
        if (!WRITE_METHODS.includes(method)) continue;
        if (/requireCompanyAccess\(/.test(body) && !ALLOWED[`${rel} ${method}`]) {
          offenders.push(`${rel} ${method}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("covers the known company write handlers", () => {
    const expected = [
      "companies/[id]/route.ts PATCH",
      "companies/[id]/branding/route.ts PATCH",
      "companies/[id]/logo/route.ts POST",
      "companies/[id]/logo/route.ts DELETE",
      "companies/[id]/updates/route.ts POST",
      "companies/[id]/metrics/route.ts POST",
      "companies/[id]/metrics/definitions/[metricId]/route.ts DELETE",
      "companies/[id]/metrics/definitions/[metricId]/values/route.ts POST",
      "companies/[id]/diligence/route.ts PATCH",
      "companies/[id]/scenarios/route.ts POST",
      "companies/[id]/scenarios/[scenarioId]/route.ts PATCH",
      "companies/[id]/scenarios/[scenarioId]/route.ts DELETE",
      "companies/[id]/members/route.ts PATCH",
      "companies/[id]/members/route.ts DELETE",
      "companies/[id]/members/invite/route.ts POST",
      "updates/[id]/route.ts PATCH",
      "updates/[id]/route.ts DELETE",
      "updates/[id]/comments/route.ts POST",
      "updates/[id]/figures/route.ts POST",
      "updates/[id]/figures/record/route.ts POST",
      "documents/upload/route.ts POST",
      "documents/confirm/route.ts POST",
      "documents/upload-failed/route.ts POST",
    ];
    const missing = expected.filter((key) => {
      const [rel, method] = key.split(" ");
      const src = fs.readFileSync(path.join(API_DIR, rel), "utf8");
      return !/requireCompanyWriteAccess\(/.test(handlers(src)[method] ?? "");
    });
    expect(missing).toEqual([]);
  });
});
