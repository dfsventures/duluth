import { describe, it, expect, vi, beforeEach } from "vitest";

// Editing Marge-filed updates any time (admin) and keeping figure provenance.
// Mocked db/auth/publish, synthetic data only.

vi.mock("@/lib/auth-guard", () => ({ requireCompanyAccess: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendUpdatePublishedEmail: vi.fn() }));
vi.mock("@/lib/publish-update", () => ({ publishUpdate: vi.fn() }));
vi.mock("@/lib/audit", () => ({ logAdminAction: vi.fn() }));

const defFindMany = vi.fn();
const updateUpdate = vi.fn();
const updateFindUnique = vi.fn();
const updateFindUniqueOrThrow = vi.fn();
const valueCreateMany = vi.fn();
const valueDeleteMany = vi.fn();
const valueFindMany = vi.fn();
const tx = {
  update: { update: updateUpdate, findUniqueOrThrow: updateFindUniqueOrThrow },
  metricValue: { createMany: valueCreateMany, deleteMany: valueDeleteMany, findMany: valueFindMany },
};
vi.mock("@/lib/db", () => ({
  db: {
    metricDefinition: { findMany: (...a: unknown[]) => defFindMany(...a) },
    update: { findUnique: (...a: unknown[]) => updateFindUnique(...a) },
    $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx),
  },
}));

import { requireCompanyAccess } from "@/lib/auth-guard";
import { publishUpdate } from "@/lib/publish-update";
import { sendUpdatePublishedEmail } from "@/lib/email";
import { logAdminAction } from "@/lib/audit";
import { PATCH } from "@/app/api/updates/[id]/route";
import { canEditUpdate, carryProvenance } from "@/lib/update-edit-rules";

const access = vi.mocked(requireCompanyAccess);
const FOUNDER = { id: "u1", roles: ["FOUNDER"] };
const ADMIN = { id: "a1", roles: ["ADMIN"] };
const OLD = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

const req = (body: unknown) =>
  new Request("https://x.test/api", { method: "PATCH", body: JSON.stringify(body) });
const call = (body: unknown) => PATCH(req(body), { params: Promise.resolve({ id: "up1" }) });

const sent = (source: string) => ({ companyId: "co-A", status: "SENT", sentAt: OLD, source });

beforeEach(() => {
  vi.clearAllMocks();
  access.mockResolvedValue({ user: ADMIN, error: null } as any);
  updateFindUnique.mockResolvedValue(sent("EMAIL_VIA_MARGE"));
  updateUpdate.mockResolvedValue({ id: "up1" });
  updateFindUniqueOrThrow.mockResolvedValue({ id: "up1" });
  defFindMany.mockResolvedValue([{ id: "d-A", companyId: "co-A" }]);
  valueFindMany.mockResolvedValue([]);
});

describe("PATCH edit window", () => {
  it("lets an admin edit an old SENT Marge update", async () => {
    const res = await call({ title: "New title" });
    expect(res.status).toBe(200);
    expect(updateUpdate).toHaveBeenCalled();
  });
  it("refuses a non-admin on an old SENT Marge update", async () => {
    access.mockResolvedValue({ user: FOUNDER, error: null } as any);
    const res = await call({ title: "New title" });
    expect(res.status).toBe(403);
    expect(updateUpdate).not.toHaveBeenCalled();
  });
  it("still refuses an admin on an old SENT non-Marge update", async () => {
    updateFindUnique.mockResolvedValue(sent("FOUNDER"));
    const res = await call({ title: "New title" });
    expect(res.status).toBe(403);
    expect(updateUpdate).not.toHaveBeenCalled();
  });
  it("sends no email, publishes nothing, and does not touch sentAt/source/sourceRef/filedAt", async () => {
    await call({ title: "New title", status: "SENT", metricValues: [{ metricDefinitionId: "d-A", value: 5, date: "2025-01-01" }] });
    expect(publishUpdate).not.toHaveBeenCalled();
    expect(sendUpdatePublishedEmail).not.toHaveBeenCalled();
    const data = updateUpdate.mock.calls[0][0].data;
    for (const k of ["sentAt", "source", "sourceRef", "filedAt"]) expect(data).not.toHaveProperty(k);
  });
});

describe("PATCH figure provenance", () => {
  const oldFigure = {
    metricDefinitionId: "d-A",
    value: "5",
    date: new Date("2025-01-01T00:00:00Z"),
    via: "marge",
    quote: "revenue was 5k",
    enteredById: "a-other",
    origin: "attachment",
  };
  it("keeps via/quote/enteredById/origin on an unchanged figure", async () => {
    valueFindMany.mockResolvedValue([oldFigure]);
    await call({ metricValues: [{ metricDefinitionId: "d-A", value: 5, date: "2025-01-01" }] });
    const row = valueCreateMany.mock.calls[0][0].data[0];
    expect(row).toMatchObject({ via: "marge", quote: "revenue was 5k", enteredById: "a-other", origin: "attachment" });
  });
  it("drops the tag on a changed value; the admin becomes the enterer", async () => {
    valueFindMany.mockResolvedValue([oldFigure]);
    await call({ metricValues: [{ metricDefinitionId: "d-A", value: 6, date: "2025-01-01" }] });
    const row = valueCreateMany.mock.calls[0][0].data[0];
    expect(row.enteredById).toBe("a1");
    for (const k of ["via", "quote", "origin"]) expect(row).not.toHaveProperty(k);
  });
  it("drops the tag on a changed date", async () => {
    valueFindMany.mockResolvedValue([oldFigure]);
    await call({ metricValues: [{ metricDefinitionId: "d-A", value: 5, date: "2025-02-01" }] });
    expect(valueCreateMany.mock.calls[0][0].data[0]).not.toHaveProperty("via");
  });
});

describe("PATCH figure checks (B-366, same as POST)", () => {
  it.each([
    ["a non-numeric value", { metricDefinitionId: "d-A", value: "abc", date: "2026-03-15" }, "Value is required"],
    ["a missing value", { metricDefinitionId: "d-A", date: "2026-03-15" }, "Value is required"],
    ["a missing date", { metricDefinitionId: "d-A", value: 5 }, "Date is required"],
    ["an unparseable date", { metricDefinitionId: "d-A", value: 5, date: "not-a-date" }, "Invalid date."],
    ["a null entry", null, "Value is required"],
  ])("400s %s and writes nothing", async (_label, entry, message) => {
    const res = await call({ title: "T", metricValues: [entry] });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe(message);
    expect(updateUpdate).not.toHaveBeenCalled();
    expect(valueDeleteMany).not.toHaveBeenCalled();
    expect(valueCreateMany).not.toHaveBeenCalled();
    expect(logAdminAction).not.toHaveBeenCalled();
  });
});

describe("PATCH keeps two figures for one metric (B-366, F210)", () => {
  it("re-creates both, each with its own provenance", async () => {
    valueFindMany.mockResolvedValue([
      { metricDefinitionId: "d-A", value: "5", date: new Date("2025-01-31T00:00:00Z"), via: "marge", quote: "q1", enteredById: null, origin: "email" },
      { metricDefinitionId: "d-A", value: "7", date: new Date("2025-02-28T00:00:00Z"), via: "marge", quote: "q2", enteredById: null, origin: "email" },
    ]);
    await call({
      metricValues: [
        { metricDefinitionId: "d-A", value: 5, date: "2025-01-31T00:00:00.000Z" },
        { metricDefinitionId: "d-A", value: 7, date: "2025-02-28T00:00:00.000Z" },
      ],
    });
    const rows = valueCreateMany.mock.calls[0][0].data;
    expect(rows).toHaveLength(2);
    expect(rows.map((r: { quote: string }) => r.quote)).toEqual(["q1", "q2"]);
  });
});

describe("PATCH audit rows (B-366, F212)", () => {
  it("an edit writes UPDATE_EDITED with field flags and figure counts, never words or figures", async () => {
    valueFindMany.mockResolvedValue([
      { metricDefinitionId: "d-A", value: "5", date: new Date("2025-01-01T00:00:00Z"), via: null, quote: null, enteredById: null, origin: null },
    ]);
    await call({ title: "Acme private title", body: "<p>Acme words</p>", metricValues: [{ metricDefinitionId: "d-A", value: 9, date: "2025-01-01" }] });
    expect(logAdminAction).toHaveBeenCalledTimes(1);
    const [actor, action, opts] = vi.mocked(logAdminAction).mock.calls[0];
    expect(actor).toBe(ADMIN);
    expect(action).toBe("UPDATE_EDITED");
    expect(opts).toEqual({
      targetType: "Update",
      targetId: "up1",
      metadata: {
        companyId: "co-A",
        updateId: "up1",
        fieldsChanged: ["title", "body"],
        wasPublished: true,
        metricValuesKept: 0,
        metricValuesAdded: 1,
        metricValuesRemoved: 1,
        addedDefinitionIds: ["d-A"],
        removedDefinitionIds: ["d-A"],
      },
    });
    const text = JSON.stringify(opts);
    for (const leak of ["Acme", "9", "words"]) expect(text).not.toContain(leak);
  });

  it("a founder publishing a draft writes UPDATE_PUBLISHED (no empty edit row)", async () => {
    access.mockResolvedValue({ user: FOUNDER, error: null } as any);
    updateFindUnique.mockResolvedValue({ companyId: "co-A", status: "DRAFT", sentAt: null, source: "FOUNDER", scheduledFor: null });
    vi.mocked(publishUpdate).mockResolvedValue({ id: "up1" } as any);
    const res = await call({ status: "SENT" });
    expect(res.status).toBe(200);
    expect(vi.mocked(logAdminAction).mock.calls.map((c) => c[1])).toEqual(["UPDATE_PUBLISHED"]);
    expect(vi.mocked(logAdminAction).mock.calls[0][2]).toEqual({
      targetType: "Update",
      targetId: "up1",
      metadata: { companyId: "co-A", updateId: "up1", wasScheduled: false },
    });
  });

  it("no publish row when nothing was published", async () => {
    updateFindUnique.mockResolvedValue({ companyId: "co-A", status: "DRAFT", sentAt: null, source: "FOUNDER", scheduledFor: null });
    vi.mocked(publishUpdate).mockResolvedValue(null);
    await call({ status: "SENT" });
    expect(logAdminAction).not.toHaveBeenCalled();
  });
});

describe("PATCH with every box cleared (B-368)", () => {
  const two = [
    { metricDefinitionId: "d-A", value: "5", date: new Date("2025-01-31T00:00:00Z"), via: null, quote: null, enteredById: null, origin: null },
    { metricDefinitionId: "d-B", value: "7", date: new Date("2025-01-31T00:00:00Z"), via: null, quote: null, enteredById: null, origin: null },
  ];

  it("an explicit empty list removes the update's figures and audits the counts", async () => {
    valueFindMany.mockResolvedValue(two);
    const res = await call({ title: "T", metricValues: [] });
    expect(res.status).toBe(200);
    expect(valueDeleteMany).toHaveBeenCalledWith({ where: { updateId: "up1" } });
    expect(valueCreateMany).not.toHaveBeenCalled();
    expect(defFindMany).not.toHaveBeenCalled();
    expect(vi.mocked(logAdminAction).mock.calls[0][2]!.metadata).toMatchObject({
      metricValuesKept: 0,
      metricValuesAdded: 0,
      metricValuesRemoved: 2,
      addedDefinitionIds: [],
      removedDefinitionIds: ["d-A", "d-B"],
    });
  });

  it("an empty list alone (no other field) still removes them", async () => {
    valueFindMany.mockResolvedValue(two);
    const res = await call({ metricValues: [] });
    expect(res.status).toBe(200);
    expect(valueDeleteMany).toHaveBeenCalledTimes(1);
    expect(updateUpdate).not.toHaveBeenCalled();
  });

  it("no metricValues field at all leaves the figures alone", async () => {
    valueFindMany.mockResolvedValue(two);
    for (const body of [{ title: "T" }, { scheduledFor: null }, { body: "<p>x</p>", period: "2026-Q3" }]) {
      updateFindUnique.mockResolvedValue({ companyId: "co-A", status: "DRAFT", sentAt: null, source: "FOUNDER", scheduledFor: null });
      const res = await call(body);
      expect(res.status).toBe(200);
    }
    expect(valueFindMany).not.toHaveBeenCalled();
    expect(valueDeleteMany).not.toHaveBeenCalled();
    expect(valueCreateMany).not.toHaveBeenCalled();
    for (const c of vi.mocked(logAdminAction).mock.calls) expect(c[2]!.metadata).not.toHaveProperty("metricValuesRemoved");
  });

  it("publishing a draft (status only) leaves the figures alone", async () => {
    updateFindUnique.mockResolvedValue({ companyId: "co-A", status: "DRAFT", sentAt: null, source: "FOUNDER", scheduledFor: null });
    vi.mocked(publishUpdate).mockResolvedValue({ id: "up1" } as any);
    await call({ status: "SENT" });
    expect(valueDeleteMany).not.toHaveBeenCalled();
  });

  it("an empty list on an update with no figures writes nothing and adds no figure counts", async () => {
    valueFindMany.mockResolvedValue([]);
    await call({ title: "T", metricValues: [] });
    expect(valueDeleteMany).not.toHaveBeenCalled();
    expect(valueCreateMany).not.toHaveBeenCalled();
    expect(vi.mocked(logAdminAction).mock.calls[0][2]!.metadata).not.toHaveProperty("metricValuesRemoved");
  });
});

describe("update-edit-rules helpers", () => {
  it("canEditUpdate", () => {
    const now = Date.now();
    expect(canEditUpdate({ status: "DRAFT", sentAt: null }, false)).toBe(true);
    expect(canEditUpdate({ status: "SENT", sentAt: OLD, source: "EMAIL_VIA_MARGE" }, true, now)).toBe(true);
    expect(canEditUpdate({ status: "SENT", sentAt: OLD, source: "EMAIL_VIA_MARGE" }, false, now)).toBe(false);
    expect(canEditUpdate({ status: "SENT", sentAt: OLD, source: "FOUNDER" }, true, now)).toBe(false);
    expect(canEditUpdate({ status: "SENT", sentAt: new Date(now - 1000), source: "FOUNDER" }, false, now)).toBe(true);
  });
  it("carryProvenance gives a non-admin editor a null enteredById", () => {
    const out = carryProvenance([], [{ metricDefinitionId: "d", value: 1, date: new Date("2025-01-01") }], null);
    expect(out[0]).toEqual({ via: null, quote: null, enteredById: null, origin: null });
  });
});
