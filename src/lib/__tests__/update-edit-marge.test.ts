import { describe, it, expect, vi, beforeEach } from "vitest";

// Editing Marge-filed updates any time (admin) and keeping figure provenance.
// Mocked db/auth/publish, synthetic data only.

vi.mock("@/lib/auth-guard", () => {
  const access = vi.fn();
  return { requireCompanyAccess: access, requireCompanyWriteAccess: access };
});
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
const revisionCreate = vi.fn();
const executeRaw = vi.fn();
const tx = {
  update: { update: updateUpdate, findUniqueOrThrow: updateFindUniqueOrThrow },
  metricValue: { createMany: valueCreateMany, deleteMany: valueDeleteMany, findMany: valueFindMany },
  updateRevision: { create: revisionCreate },
  $executeRaw: executeRaw,
};
// Part 49: the "before" and "after" reads of a published update (calls with a `select`) take rows from
// this queue; with an empty queue both reads return ROW, so nothing changed.
type Row = { title: string; period: string; body: string; metricValues: unknown[] };
const ROW: Row = { title: "T", period: "2026-Q3", body: "<p>x</p>", metricValues: [] };
let revRows: Row[] = [];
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
  revRows = [];
  updateFindUniqueOrThrow.mockImplementation(async (a: { select?: unknown }) =>
    a?.select ? (revRows.shift() ?? ROW) : { id: "up1" }
  );
  revisionCreate.mockResolvedValue({ id: "rev1" });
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
    revRows = [ROW, { ...ROW, title: "Acme private title", body: "<p>Acme words</p>" }];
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
        revisionId: "rev1",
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
    revRows = [{ ...ROW, title: "Old" }, ROW];
    await call({ title: "T", metricValues: [] });
    expect(valueDeleteMany).not.toHaveBeenCalled();
    expect(valueCreateMany).not.toHaveBeenCalled();
    expect(vi.mocked(logAdminAction).mock.calls[0][2]!.metadata).not.toHaveProperty("metricValuesRemoved");
  });
});

describe("PATCH keeps a copy of each change to a published update (Part 49, WS192)", () => {
  const fig = (value: string, id = "mv1") => ({
    id,
    metricDefinitionId: "d-A",
    value,
    date: new Date("2025-01-31T00:00:00Z"),
    via: "marge",
    origin: "email",
    metricDefinition: { name: "MRR", unit: "USD" },
  });
  const DRAFT = { companyId: "co-A", status: "DRAFT", sentAt: null, source: "FOUNDER", scheduledFor: null, title: "T", period: "2026-Q3", body: "<p>x</p>" };

  it("a title-only change writes one row: title after set, the rest null, figures before with names", async () => {
    revRows = [{ ...ROW, metricValues: [fig("5")] }, { ...ROW, title: "New title", metricValues: [fig("5")] }];
    const res = await call({ title: "New title" });
    expect(res.status).toBe(200);
    expect(executeRaw).toHaveBeenCalledTimes(1);
    expect(revisionCreate).toHaveBeenCalledTimes(1);
    const data = revisionCreate.mock.calls[0][0].data;
    expect(data).toMatchObject({
      updateId: "up1",
      editedById: "a1",
      changed: ["title"],
      titleBefore: "T",
      titleAfter: "New title",
      periodBefore: "2026-Q3",
      periodAfter: null,
      bodyBefore: "<p>x</p>",
      bodyAfter: null,
    });
    expect(data.figuresAfter).toBeUndefined();
    expect(data.figuresBefore).toEqual([
      { definitionId: "d-A", name: "MRR", unit: "USD", value: "5", date: "2025-01-31T00:00:00.000Z", via: "marge", origin: "email" },
    ]);
  });

  it("a figure value change writes changed = [figures] with both snapshots", async () => {
    revRows = [{ ...ROW, metricValues: [fig("5")] }, { ...ROW, metricValues: [fig("6", "mv2")] }];
    await call({ metricValues: [{ metricDefinitionId: "d-A", value: 6, date: "2025-01-31" }] });
    const data = revisionCreate.mock.calls[0][0].data;
    expect(data.changed).toEqual(["figures"]);
    expect(data.figuresBefore[0].value).toBe("5");
    expect(data.figuresAfter[0].value).toBe("6");
  });

  it("an unchanged figure re-created with a new id is not a change: no row, no audit row", async () => {
    valueFindMany.mockResolvedValue([{ ...fig("5"), quote: null, enteredById: null }]);
    revRows = [{ ...ROW, metricValues: [fig("5")] }, { ...ROW, metricValues: [fig("5.0", "mv9")] }];
    const res = await call({ title: "T", period: "2026-Q3", body: "<p>x</p>", metricValues: [{ metricDefinitionId: "d-A", value: 5, date: "2025-01-31" }] });
    expect(res.status).toBe(200);
    expect(revisionCreate).not.toHaveBeenCalled();
    expect(logAdminAction).not.toHaveBeenCalled();
  });

  it("a draft edit, a publish and a schedule write no row", async () => {
    vi.mocked(publishUpdate).mockResolvedValue({ id: "up1" } as any);
    for (const body of [{ title: "Changed" }, { status: "SENT" }, { scheduledFor: new Date(Date.now() + 864e5).toISOString() }]) {
      updateFindUnique.mockResolvedValue(DRAFT);
      const res = await call(body);
      expect(res.status).toBe(200);
    }
    expect(executeRaw).not.toHaveBeenCalled();
    expect(revisionCreate).not.toHaveBeenCalled();
  });

  it("the row is written inside the transaction: a failed write fails the save and logs nothing", async () => {
    revRows = [ROW, { ...ROW, title: "New title" }];
    revisionCreate.mockRejectedValue(new Error("no table"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await call({ title: "New title" });
    spy.mockRestore();
    expect(res.status).toBe(500);
    expect(logAdminAction).not.toHaveBeenCalled();
  });

  it("F227: the audit row lists only what changed (published), with the revision id and no words", async () => {
    revRows = [ROW, { ...ROW, period: "2026-Q4" }];
    await call({ title: "T", period: "2026-Q4", body: "<p>x</p>" });
    const meta = vi.mocked(logAdminAction).mock.calls[0][2]!.metadata!;
    expect(meta.fieldsChanged).toEqual(["period"]);
    expect(meta.revisionId).toBe("rev1");
    expect(JSON.stringify(meta)).not.toContain("2026-Q4");
  });

  it("F227: a draft save compares with the stored row; an unchanged draft save logs nothing", async () => {
    updateFindUnique.mockResolvedValue(DRAFT);
    await call({ title: "T", period: "2026-Q3", body: "<p>new</p>" });
    expect(vi.mocked(logAdminAction).mock.calls[0][2]!.metadata).toMatchObject({ fieldsChanged: ["body"], wasPublished: false });
    expect(vi.mocked(logAdminAction).mock.calls[0][2]!.metadata).not.toHaveProperty("revisionId");
    vi.mocked(logAdminAction).mockClear();
    updateFindUnique.mockResolvedValue(DRAFT);
    await call({ title: "T", period: "2026-Q3", body: "<p>x</p>" });
    expect(logAdminAction).not.toHaveBeenCalled();
  });
});

describe("PATCH status back to draft on a published update", () => {
  const recent = () => ({ companyId: "co-A", status: "SENT", sentAt: new Date(Date.now() - 60_000), source: "FOUNDER", scheduledFor: null, title: "T", period: "2026-Q3", body: "<p>x</p>" });

  it("refuses a non-admin with a 403 and writes nothing", async () => {
    access.mockResolvedValue({ user: FOUNDER, error: null } as any);
    updateFindUnique.mockResolvedValue(recent());
    const res = await call({ status: "DRAFT" });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("Published updates can't be moved back to draft.");
    expect(updateUpdate).not.toHaveBeenCalled();
  });

  it("still lets an admin do it", async () => {
    updateFindUnique.mockResolvedValue(recent());
    const res = await call({ status: "DRAFT" });
    expect(res.status).toBe(200);
    expect(updateUpdate.mock.calls[0][0].data).toMatchObject({ status: "DRAFT" });
  });

  it("a non-admin can still edit a recent published update, and save a draft as a draft", async () => {
    access.mockResolvedValue({ user: FOUNDER, error: null } as any);
    updateFindUnique.mockResolvedValue(recent());
    expect((await call({ title: "New" })).status).toBe(200);
    updateFindUnique.mockResolvedValue({ ...recent(), status: "DRAFT", sentAt: null });
    expect((await call({ status: "DRAFT", title: "New" })).status).toBe(200);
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
