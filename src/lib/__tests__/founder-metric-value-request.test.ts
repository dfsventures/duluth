import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/auth-guard", () => ({ requireCompanyAccess: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: {} }));

import { metricValueRequest } from "@/lib/metric-value-request";
import * as history from "@/app/api/companies/[id]/metrics/history/route";
import * as values from "@/app/api/companies/[id]/metrics/definitions/[metricId]/values/route";

// F180: the founder Metrics page posted to /metrics/history, which has no
// POST, so recording a figure always failed with "Failed to add value".

describe("founder Metrics page: record a value", () => {
  it("posts { value, date } to the definition's values route", () => {
    const { url, init } = metricValueRequest("co1", "d1", { date: "2026-11-30", value: 1250.5 });
    expect(url).toBe("/api/companies/co1/metrics/definitions/d1/values");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ value: 1250.5, date: "2026-11-30" });
  });

  it("targets a route that accepts POST (the history route is GET only)", () => {
    expect(typeof values.POST).toBe("function");
    expect("POST" in history).toBe(false);
  });
});
