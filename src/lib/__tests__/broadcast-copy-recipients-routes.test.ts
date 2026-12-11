import { describe, it, expect, vi, beforeEach } from "vitest";

// Part 50 (WS197.5): the Broadcast copies routes and the users PATCH tick box.
// Mocked db, requireAdmin and logAdminAction. Placeholder addresses only.

vi.mock("@/lib/auth-guard", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/lib/audit", () => ({ logAdminAction: vi.fn() }));

const m = vi.hoisted(() => ({
  user: { findFirst: vi.fn(), update: vi.fn(), findMany: vi.fn() },
  broadcastCopyRecipient: { findMany: vi.fn(), findUnique: vi.fn(), count: vi.fn(), upsert: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/lib/db", () => ({ db: m }));

import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-guard";
import { logAdminAction } from "@/lib/audit";
import { GET, POST } from "@/app/api/admin/broadcast-copy-recipients/route";
import { DELETE } from "@/app/api/admin/broadcast-copy-recipients/[id]/route";
import { PATCH } from "@/app/api/admin/users/[id]/route";
import { GET as usersGET } from "@/app/api/admin/users/route";

const ADMIN = { id: "a1", email: "admin@example.com", roles: ["ADMIN"] };
const URL_BASE = "https://molly.example/api/admin/broadcast-copy-recipients";

const post = (body: unknown) =>
  POST(new Request(URL_BASE, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
const del = (id: string) => DELETE(new Request(`${URL_BASE}/${id}`, { method: "DELETE" }), { params: Promise.resolve({ id }) });
const patch = (id: string, body: unknown) =>
  PATCH(new Request(`https://molly.example/api/admin/users/${id}`, { method: "PATCH", body: JSON.stringify(body) }), {
    params: Promise.resolve({ id }),
  });

beforeEach(() => {
  vi.mocked(requireAdmin).mockResolvedValue({ user: ADMIN, error: null } as never);
  vi.mocked(logAdminAction).mockReset();
  for (const group of Object.values(m)) for (const fn of Object.values(group)) fn.mockReset();
  m.user.findFirst.mockResolvedValue(null);
  m.broadcastCopyRecipient.findUnique.mockResolvedValue(null);
  m.broadcastCopyRecipient.count.mockResolvedValue(0);
  m.broadcastCopyRecipient.upsert.mockImplementation(async ({ create }: { create: { email: string } }) => ({
    id: "r1",
    email: create.email,
    createdAt: new Date(0),
  }));
});

describe("admin only", () => {
  it("a non-admin gets 403 and nothing is read or written", async () => {
    vi.mocked(requireAdmin).mockResolvedValue({ user: null, error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) } as never);
    expect((await GET()).status).toBe(403);
    expect((await post({ email: "sam@example.com" })).status).toBe(403);
    expect((await del("r1")).status).toBe(403);
    expect((await patch("u1", { receivesBroadcastCopy: false })).status).toBe(403);
    expect(m.broadcastCopyRecipient.findMany).not.toHaveBeenCalled();
    expect(m.broadcastCopyRecipient.upsert).not.toHaveBeenCalled();
    expect(m.broadcastCopyRecipient.delete).not.toHaveBeenCalled();
    expect(m.user.update).not.toHaveBeenCalled();
  });
});

describe("POST /api/admin/broadcast-copy-recipients", () => {
  it("trims and lower-cases, creates with the database id, and audits", async () => {
    const res = await post({ email: "  Sam@Example.com " });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ id: "r1", email: "sam@example.com" });
    expect(m.broadcastCopyRecipient.upsert).toHaveBeenCalledWith({
      where: { email: "sam@example.com" },
      create: { email: "sam@example.com" },
      update: {},
    });
    expect(logAdminAction).toHaveBeenCalledWith(ADMIN, "BROADCAST_COPY_RECIPIENT_ADDED", {
      targetType: "BroadcastCopyRecipient",
      targetId: "r1",
      metadata: { email: "sam@example.com" },
    });
  });

  it("refuses something that isn't an address", async () => {
    for (const email of ["name@", "a b@example.com", "sam@example", "", 42, undefined]) {
      const res = await post({ email });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "That doesn't look like an email address." });
    }
    expect(m.broadcastCopyRecipient.upsert).not.toHaveBeenCalled();
  });

  it("refuses a team admin's address", async () => {
    m.user.findFirst.mockResolvedValue({ id: "u1" });
    const res = await post({ email: "Sam@Example.com" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Already on the list as a team admin." });
    expect(m.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { roles: { has: "ADMIN" }, email: { equals: "sam@example.com", mode: "insensitive" } } })
    );
    expect(m.broadcastCopyRecipient.upsert).not.toHaveBeenCalled();
  });

  it("refuses the 21st address, but re-adding one already there is still fine", async () => {
    m.broadcastCopyRecipient.count.mockResolvedValue(20);
    const res = await post({ email: "new@example.com" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "You can add up to 20 addresses." });
    expect(m.broadcastCopyRecipient.upsert).not.toHaveBeenCalled();

    m.broadcastCopyRecipient.findUnique.mockResolvedValue({ id: "r1", email: "old@example.com" });
    expect((await post({ email: "old@example.com" })).status).toBe(201);
  });
});

describe("DELETE /api/admin/broadcast-copy-recipients/[id]", () => {
  it("404s an unknown id without deleting", async () => {
    const res = await del("nope");
    expect(res.status).toBe(404);
    expect(m.broadcastCopyRecipient.delete).not.toHaveBeenCalled();
    expect(logAdminAction).not.toHaveBeenCalled();
  });

  it("deletes and audits", async () => {
    m.broadcastCopyRecipient.findUnique.mockResolvedValue({ id: "r1", email: "sam@example.com" });
    const res = await del("r1");
    expect(res.status).toBe(204);
    expect(m.broadcastCopyRecipient.delete).toHaveBeenCalledWith({ where: { id: "r1" } });
    expect(logAdminAction).toHaveBeenCalledWith(ADMIN, "BROADCAST_COPY_RECIPIENT_REMOVED", {
      targetType: "BroadcastCopyRecipient",
      targetId: "r1",
      metadata: { email: "sam@example.com" },
    });
  });
});

describe("PATCH /api/admin/users/[id]", () => {
  beforeEach(() => {
    m.user.update.mockImplementation(async ({ data }: { data: object }) => ({ id: "u1", name: "Sam Example", email: "sam@example.com", receivesDigest: true, receivesBroadcastCopy: true, ...data }));
  });

  it("receivesBroadcastCopy writes only that field and audits the new action", async () => {
    const res = await patch("u1", { receivesBroadcastCopy: false });
    expect(res.status).toBe(200);
    expect(m.user.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "u1" }, data: { receivesBroadcastCopy: false } }));
    expect(vi.mocked(logAdminAction).mock.calls).toEqual([
      [ADMIN, "ADMIN_BROADCAST_COPY_UPDATED", { targetType: "User", targetId: "u1", metadata: { receivesBroadcastCopy: false } }],
    ]);
  });

  it("receivesDigest works as before", async () => {
    const res = await patch("u1", { receivesDigest: true });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: "u1", name: "Sam Example", email: "sam@example.com", receivesDigest: true });
    expect(m.user.update).toHaveBeenCalledWith(expect.objectContaining({ data: { receivesDigest: true } }));
    expect(vi.mocked(logAdminAction).mock.calls).toEqual([
      [ADMIN, "ADMIN_DIGEST_SUBSCRIPTION_UPDATED", { targetType: "User", targetId: "u1", metadata: { receivesDigest: true } }],
    ]);
  });

  it("400s when neither flag is a boolean, and other fields are never written", async () => {
    for (const body of [{}, { receivesDigest: "yes" }, { roles: ["ADMIN"] }, null]) {
      const res = await patch("u1", body);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "Nothing to update" });
    }
    expect(m.user.update).not.toHaveBeenCalled();
    await patch("u1", { receivesBroadcastCopy: true, roles: ["FOUNDER"] });
    expect(m.user.update).toHaveBeenCalledWith(expect.objectContaining({ data: { receivesBroadcastCopy: true } }));
  });
});

describe("GET /api/admin/users", () => {
  it("adds receivesBroadcastCopy and status to the admin list, keeping the old fields", async () => {
    m.user.findMany.mockResolvedValue([]);
    await usersGET();
    expect(m.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { roles: { has: "ADMIN" } },
        select: { id: true, name: true, email: true, receivesDigest: true, receivesBroadcastCopy: true, status: true },
      })
    );
  });
});
