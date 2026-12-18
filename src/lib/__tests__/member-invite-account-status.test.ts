import { describe, it, expect, vi, beforeEach } from "vitest";

// POST /api/companies/[id]/members/invite: only an admin can invite someone whose account is
// pending or rejected; a company owner gets a neutral refusal. Mocked db/auth/email/rate-limit;
// synthetic data only.

vi.mock("@/lib/auth-guard", () => {
  const access = vi.fn();
  return { requireCompanyAccess: access, requireCompanyWriteAccess: access };
});
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: vi.fn(() => Promise.resolve(true)) }));
vi.mock("@/lib/email", () => ({
  sendTeamInviteEmail: vi.fn(() => Promise.resolve()),
  sendMemberAddedEmail: vi.fn(() => Promise.resolve()),
}));
vi.mock("@/lib/setup-token", () => ({
  generateSetupToken: vi.fn(() => ({ token: "tok", tokenExpiresAt: new Date("2099-01-01") })),
  isSetupTokenExpired: vi.fn(() => false),
}));

const mockMembershipFind = vi.fn();
const mockMembershipCreate = vi.fn();
const mockCompanyFind = vi.fn();
const mockUserFind = vi.fn();
const mockUserCreate = vi.fn();
const mockUserUpdate = vi.fn();
vi.mock("@/lib/db", () => ({
  db: {
    userCompanyMembership: {
      findUnique: (...a: unknown[]) => mockMembershipFind(...a),
      create: (...a: unknown[]) => mockMembershipCreate(...a),
    },
    company: { findUnique: (...a: unknown[]) => mockCompanyFind(...a) },
    user: {
      findUnique: (...a: unknown[]) => mockUserFind(...a),
      create: (...a: unknown[]) => mockUserCreate(...a),
      update: (...a: unknown[]) => mockUserUpdate(...a),
    },
  },
}));

import { requireCompanyAccess } from "@/lib/auth-guard";
import { sendTeamInviteEmail } from "@/lib/email";
import { POST } from "@/app/api/companies/[id]/members/invite/route";

const OWNER = { id: "owner-1", name: "Owner", roles: ["FOUNDER"] };
const ADMIN = { id: "admin-1", name: "Admin", roles: ["ADMIN"] };

function req(body: unknown) {
  return new Request("https://molly.example/api/companies/c1/members/invite", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}
const params = { params: Promise.resolve({ id: "c1" }) };
const account = (status: string) => ({ id: "u2", email: "person@example.com", name: "P", roles: ["FOUNDER"], status, passwordHash: null });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireCompanyAccess).mockResolvedValue({ user: OWNER, error: null } as any);
  mockCompanyFind.mockResolvedValue({ id: "c1", name: "Acme" });
  mockUserCreate.mockResolvedValue({ id: "u3", email: "new@example.com", name: null, roles: ["FOUNDER"] });
  mockMembershipCreate.mockResolvedValue({ id: "m1", role: "MEMBER" });
});

describe("invite and account status", () => {
  for (const status of ["PENDING", "REJECTED"]) {
    it(`a company owner cannot invite a ${status.toLowerCase()} account; nothing changes`, async () => {
      // caller's own membership first (OWNER), then the target's
      mockMembershipFind.mockResolvedValueOnce({ role: "OWNER" });
      mockUserFind.mockResolvedValue(account(status));
      const res = await POST(req({ email: "person@example.com" }), params);
      expect(res.status).toBe(403);
      const body = await res.json();
      expect(body.error).toMatch(/couldn't invite this person/);
      expect(body.error).not.toMatch(/pending|rejected|approved/i);
      expect(mockUserUpdate).not.toHaveBeenCalled();
      expect(mockMembershipCreate).not.toHaveBeenCalled();
      expect(sendTeamInviteEmail).not.toHaveBeenCalled();
    });

    it(`an admin can still invite a ${status.toLowerCase()} account (approves and invites)`, async () => {
      vi.mocked(requireCompanyAccess).mockResolvedValue({ user: ADMIN, error: null } as any);
      mockUserFind.mockResolvedValue(account(status));
      mockMembershipFind.mockResolvedValue(null);
      const res = await POST(req({ email: "person@example.com" }), params);
      expect(res.status).toBe(200);
      expect(mockUserUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "APPROVED" }) }));
      expect(sendTeamInviteEmail).toHaveBeenCalledTimes(1);
    });
  }

  it("a company owner can still invite someone with no account", async () => {
    mockMembershipFind.mockResolvedValueOnce({ role: "OWNER" });
    mockUserFind.mockResolvedValue(null);
    const res = await POST(req({ email: "new@example.com" }), params);
    expect(res.status).toBe(200);
    expect(mockUserCreate).toHaveBeenCalled();
    expect(sendTeamInviteEmail).toHaveBeenCalledTimes(1);
  });

  it("a company owner can still add an approved account", async () => {
    mockMembershipFind.mockResolvedValueOnce({ role: "OWNER" }).mockResolvedValueOnce(null);
    mockUserFind.mockResolvedValue(account("APPROVED"));
    const res = await POST(req({ email: "person@example.com" }), params);
    expect(res.status).toBe(200);
    expect(mockMembershipCreate).toHaveBeenCalled();
  });
});
