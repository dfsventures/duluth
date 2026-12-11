import { describe, it, expect, vi, beforeEach } from "vitest";

// B-457 (F230, F231): the weekly digest sends one email per address, and the
// "Additional recipients" box uses the Broadcast copies address check.
// Mocked db, requireAdmin, logAdminAction and email. Placeholder addresses only.

vi.mock("@/lib/auth-guard", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/lib/audit", () => ({ logAdminAction: vi.fn() }));
vi.mock("@/lib/board-server", () => ({ buildDigestActionItems: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendWeeklyDigestEmail: vi.fn(), BASE_URL: "https://molly.example" }));

const m = vi.hoisted(() => ({
  weeklyDigest: { findUnique: vi.fn(), update: vi.fn() },
  user: { findMany: vi.fn() },
  digestExtraRecipient: { findMany: vi.fn(), upsert: vi.fn() },
}));
vi.mock("@/lib/db", () => ({ db: m }));

import { requireAdmin } from "@/lib/auth-guard";
import { logAdminAction } from "@/lib/audit";
import { sendWeeklyDigestEmail } from "@/lib/email";
import { POST as addPOST } from "@/app/api/admin/digest-recipients/route";
import { POST as sendPOST } from "@/app/api/admin/digest/[id]/send/route";
import { mergeAddresses, mergeCopyRecipients } from "@/lib/broadcast-copy-recipients";

const ADMIN = { id: "a1", email: "admin@example.com", roles: ["ADMIN"] };

beforeEach(() => {
  vi.mocked(requireAdmin).mockResolvedValue({ user: ADMIN, error: null } as never);
  vi.mocked(logAdminAction).mockReset();
  vi.mocked(sendWeeklyDigestEmail).mockReset();
  for (const group of Object.values(m)) for (const fn of Object.values(group)) fn.mockReset();
  m.digestExtraRecipient.upsert.mockImplementation(async ({ create }: { create: { id: string; email: string } }) => ({
    ...create,
    createdAt: new Date(0),
  }));
  delete process.env.SLACK_DIGEST_WEBHOOK_URL;
});

describe("mergeAddresses", () => {
  it("cleans, keeps first occurrence, skips non-addresses, no cap", () => {
    expect(mergeAddresses([" Sam@Example.com"], ["sam@example.com ", "jo@example.com", "a@b"])).toEqual([
      "sam@example.com",
      "jo@example.com",
    ]);
    const many = Array.from({ length: 60 }, (_, i) => `p${i}@example.com`);
    expect(mergeAddresses(many)).toHaveLength(60);
  });

  it("Broadcast copies still caps at 50", () => {
    const many = Array.from({ length: 60 }, (_, i) => `p${i}@example.com`);
    expect(mergeCopyRecipients(many, [], [])).toHaveLength(50);
  });
});

describe("POST /api/admin/digest/[id]/send (F230)", () => {
  const send = () => sendPOST(new Request("https://molly.example/x", { method: "POST" }), { params: Promise.resolve({ id: "d1" }) });

  beforeEach(() => {
    m.weeklyDigest.findUnique
      .mockResolvedValueOnce({ sentAt: null })
      .mockResolvedValueOnce({ id: "d1", title: "T", sections: [], slackPostedAt: null, sentAt: null, todos: [] });
  });

  it("an address that is both a ticked admin and an extra gets one email", async () => {
    m.user.findMany.mockResolvedValue([{ email: "Sam@Example.com" }, { email: "jo@example.com" }]);
    m.digestExtraRecipient.findMany.mockResolvedValue([{ email: " sam@example.com" }, { email: "extra@example.com" }]);
    const res = await send();
    expect(res.status).toBe(200);
    const to = vi.mocked(sendWeeklyDigestEmail).mock.calls.map((c) => c[0].toEmail);
    expect(to).toEqual(["sam@example.com", "jo@example.com", "extra@example.com"]);
    expect(vi.mocked(logAdminAction).mock.calls[0][2]).toMatchObject({ metadata: { recipientCount: 3 } });
  });

  it("still 400s when nobody is on the list", async () => {
    m.user.findMany.mockResolvedValue([]);
    m.digestExtraRecipient.findMany.mockResolvedValue([]);
    const res = await send();
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "No digest recipients configured" });
    expect(sendWeeklyDigestEmail).not.toHaveBeenCalled();
  });
});

describe("POST /api/admin/digest-recipients (F231)", () => {
  const post = (body: unknown) =>
    addPOST(
      new Request("https://molly.example/api/admin/digest-recipients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
    );

  it("refuses something that isn't an address, with the Broadcast copies text", async () => {
    for (const email of ["a@b", "name@", "a b@example.com", "sam@example", "", "   ", 42, undefined]) {
      const res = await post({ email });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "That doesn't look like an email address." });
    }
    expect(m.digestExtraRecipient.upsert).not.toHaveBeenCalled();
    expect(logAdminAction).not.toHaveBeenCalled();
  });

  it("trims and lower-cases, upserts (re-adding stays idempotent) and audits", async () => {
    const res = await post({ email: "  Sam@Example.com " });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ email: "sam@example.com" });
    expect(m.digestExtraRecipient.upsert).toHaveBeenCalledWith({
      where: { email: "sam@example.com" },
      create: { id: expect.any(String), email: "sam@example.com" },
      update: {},
    });
    expect(logAdminAction).toHaveBeenCalledWith(ADMIN, "DIGEST_RECIPIENT_ADDED", expect.objectContaining({ metadata: { email: "sam@example.com" } }));
  });
});
