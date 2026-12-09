import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextResponse } from "next/server";

// Part 49 (WS193): GET /api/updates/[id]/history. Mocked db and auth, synthetic data only.

vi.mock("@/lib/auth-guard", () => ({ requireAdmin: vi.fn(), requireCompanyAccess: vi.fn() }));

const updateFindUnique = vi.fn();
const revisionFindMany = vi.fn();
const auditFindMany = vi.fn();
const userFindMany = vi.fn();
vi.mock("@/lib/db", () => ({
  db: {
    update: { findUnique: (...a: unknown[]) => updateFindUnique(...a) },
    updateRevision: { findMany: (...a: unknown[]) => revisionFindMany(...a) },
    auditLog: { findMany: (...a: unknown[]) => auditFindMany(...a) },
    user: { findMany: (...a: unknown[]) => userFindMany(...a) },
  },
}));

import { requireAdmin, requireCompanyAccess } from "@/lib/auth-guard";
import { GET } from "@/app/api/updates/[id]/history/route";
import { GET as GET_UPDATE } from "@/app/api/updates/[id]/route";
import { mergeHistory, type RevisionRow, type HistoryAuditRow } from "@/lib/update-revisions";

const ADMIN = { id: "a1", email: "admin@example.com", roles: ["ADMIN"] };
const call = (id = "up1") => GET(new Request("https://x.test/api"), { params: Promise.resolve({ id }) });

const SENT_AT = new Date("2026-12-02T09:15:00Z");
const rev = (at: string, over: Partial<RevisionRow> = {}): RevisionRow => ({
  createdAt: new Date(at),
  editedByEmail: "sam@example.com",
  editedBy: { name: "Sam Example", email: "sam@example.com" },
  changed: ["title"],
  titleBefore: "Old",
  titleAfter: "New",
  periodBefore: "2026-Q3",
  periodAfter: null,
  bodyBefore: "<p>a</p>",
  bodyAfter: null,
  figuresBefore: [],
  figuresAfter: null,
  ...over,
});
const audit = (action: string, at: string, metadata: Record<string, unknown>): HistoryAuditRow => ({
  action,
  createdAt: new Date(at),
  actorId: "a2",
  actorEmail: "alex@example.com",
  metadata,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireAdmin).mockResolvedValue({ user: ADMIN, error: null } as any);
  updateFindUnique.mockResolvedValue({ id: "up1", status: "SENT", sentAt: SENT_AT, createdBy: { name: "Pat Founder", email: "pat@example.com" } });
  revisionFindMany.mockResolvedValue([]);
  auditFindMany.mockResolvedValue([]);
  userFindMany.mockResolvedValue([{ id: "a2", name: "Alex Admin" }]);
});

describe("GET /api/updates/[id]/history", () => {
  it("an update with no edits returns { published, entries: [] }", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ published: { at: SENT_AT.toISOString(), by: "Pat Founder" }, entries: [] });
  });

  it("admins get every kind, newest first, with names", async () => {
    revisionFindMany.mockResolvedValue([rev("2026-12-09T14:05:00Z")]);
    auditFindMany.mockResolvedValue([
      audit("UPDATE_EDITED", "2026-12-09T14:05:00Z", { revisionId: "r1", wasPublished: true }),
      audit("UPDATE_EDITED", "2026-12-08T10:00:00Z", { wasPublished: true }),
      audit("UPDATE_FIGURES_RECORDED", "2026-12-09T16:00:00Z", { updateId: "up1", written: 3 }),
      audit("METRIC_VALUE_DELETED", "2026-12-10T08:00:00Z", { updateId: "up1" }),
    ]);
    const body = await (await call()).json();
    expect(body.entries.map((e: { kind: string }) => e.kind)).toEqual([
      "figure_deleted",
      "figures_recorded",
      "edit",
      "edit_untracked",
    ]);
    expect(body.entries[1]).toMatchObject({ by: "Alex Admin", count: 3 });
    expect(body.entries[2]).toMatchObject({ by: "Sam Example", changed: ["title"], title: { before: "Old", after: "New" }, period: { before: "2026-Q3", after: "2026-Q3" } });
  });

  it("a non-admin gets 403 and nothing is read", async () => {
    vi.mocked(requireAdmin).mockResolvedValue({ user: null, error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) } as any);
    const res = await call();
    expect(res.status).toBe(403);
    expect(updateFindUnique).not.toHaveBeenCalled();
  });

  it("an unknown id is 404", async () => {
    updateFindUnique.mockResolvedValue(null);
    expect((await call("nope")).status).toBe(404);
  });

  it("filters the deleted-figure audit rows to this update in the query", async () => {
    await call();
    const where = auditFindMany.mock.calls[0][0].where;
    expect(where.OR[1]).toMatchObject({
      action: "METRIC_VALUE_DELETED",
      targetType: "MetricValue",
      metadata: { path: ["updateId"], equals: "up1" },
      createdAt: { gte: SENT_AT },
    });
  });
});

describe("mergeHistory", () => {
  it("doesn't list an edit twice, skips draft-time edits and another update's deleted figure", () => {
    const out = mergeHistory(
      "up1",
      [rev("2026-12-09T14:05:00Z", { changed: ["figures"], figuresBefore: [{ value: "5" }], figuresAfter: [{ value: "6" }] } as any)],
      [
        audit("UPDATE_EDITED", "2026-12-09T14:05:00Z", { revisionId: "r1", wasPublished: true }),
        audit("UPDATE_EDITED", "2026-12-01T10:00:00Z", { wasPublished: false }),
        audit("METRIC_VALUE_DELETED", "2026-12-10T08:00:00Z", { updateId: "other" }),
      ],
      new Map()
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ kind: "edit", figures: { before: [{ value: "5" }], after: [{ value: "6" }] } });
  });

  it("falls back to the editor's email when there is no name", () => {
    const out = mergeHistory("up1", [rev("2026-12-09T14:05:00Z", { editedBy: null })], [audit("UPDATE_EDITED", "2026-12-08T10:00:00Z", { wasPublished: true })], new Map());
    expect(out.map((e) => e.by)).toEqual(["sam@example.com", "alex@example.com"]);
  });
});

describe("GET /api/updates/[id] is unchanged (no history fields)", () => {
  it("the update read never touches revisions", async () => {
    vi.mocked(requireCompanyAccess).mockResolvedValue({ user: ADMIN, error: null } as any);
    updateFindUnique.mockResolvedValueOnce({ companyId: "co-A" }).mockResolvedValueOnce({ id: "up1", metricValues: [], status: "SENT" });
    const res = await GET_UPDATE(new Request("https://x.test/api"), { params: Promise.resolve({ id: "up1" }) });
    const body = await res.json();
    expect(revisionFindMany).not.toHaveBeenCalled();
    expect(body).not.toHaveProperty("revisions");
    expect(JSON.stringify(updateFindUnique.mock.calls[1][0])).not.toContain("revisions");
  });
});
