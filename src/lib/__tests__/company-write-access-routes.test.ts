import { describe, it, expect, vi, beforeEach } from "vitest";

// Read-only team role on a sample of company write routes, with the REAL
// auth-guard (only auth and db are mocked). VIEWER gets 403 and nothing is
// written; OWNER, MEMBER and admins get past the guard; non-members get 403
// as before. Synthetic data only.

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/audit", () => ({ logAdminAction: vi.fn(() => Promise.resolve()) }));
vi.mock("@/lib/logo-store", () => ({ refreshEmailLogo: vi.fn(() => Promise.resolve(null)) }));
vi.mock("@/lib/email", () => ({ sendCommentNotificationEmail: vi.fn(() => Promise.resolve()) }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: vi.fn(() => Promise.resolve(true)) }));

const h = vi.hoisted(() => ({
  membershipFind: vi.fn(),
  membershipFindMany: vi.fn(),
  companyFind: vi.fn(),
  companyUpdate: vi.fn(),
  updateFind: vi.fn(),
  updateFindMany: vi.fn(),
  scenarioCreate: vi.fn(),
  linkCreate: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    userCompanyMembership: {
      findUnique: (...a: unknown[]) => h.membershipFind(...a),
      findMany: (...a: unknown[]) => h.membershipFindMany(...a),
    },
    company: {
      findUnique: (...a: unknown[]) => h.companyFind(...a),
      update: (...a: unknown[]) => h.companyUpdate(...a),
    },
    update: {
      findUnique: (...a: unknown[]) => h.updateFind(...a),
      findMany: (...a: unknown[]) => h.updateFindMany(...a),
    },
    capTableScenario: { create: (...a: unknown[]) => h.scenarioCreate(...a) },
    shareableLink: { create: (...a: unknown[]) => h.linkCreate(...a) },
  },
}));

import { auth } from "@/lib/auth";
import { PATCH as brandingPatch } from "@/app/api/companies/[id]/branding/route";
import { POST as commentPost } from "@/app/api/updates/[id]/comments/route";
import { POST as scenarioPost } from "@/app/api/companies/[id]/scenarios/route";
import { POST as linkPost } from "@/app/api/links/route";

const mockAuth = vi.mocked(auth);

function signIn(roles: string[] = ["FOUNDER"]) {
  mockAuth.mockResolvedValue({ user: { id: "u1", email: "f@acme.test", roles, status: "APPROVED" } } as any);
}
function teamRole(role: "OWNER" | "MEMBER" | "VIEWER" | null) {
  h.membershipFind.mockResolvedValue(role ? { id: "m1", userId: "u1", companyId: "c1", role } : null);
}
const params = (id: string) => ({ params: Promise.resolve({ id }) });
function req(body: unknown) {
  return new Request("http://test/x", { method: "POST", body: JSON.stringify(body) });
}

beforeEach(() => {
  vi.clearAllMocks();
  h.updateFind.mockResolvedValue({ companyId: "c1", title: "T", period: "Q1", company: { name: "Acme" } });
});

describe("PATCH /api/companies/[id]/branding", () => {
  it("refuses a VIEWER with 403 and writes nothing", async () => {
    signIn();
    teamRole("VIEWER");
    const res = await brandingPatch(req({ brandColor: "#112233" }), params("c1"));
    expect(res.status).toBe(403);
    expect(h.companyFind).not.toHaveBeenCalled();
    expect(h.companyUpdate).not.toHaveBeenCalled();
  });

  it.each(["OWNER", "MEMBER"] as const)("lets a %s past the guard", async (role) => {
    signIn();
    teamRole(role);
    const res = await brandingPatch(req(null), params("c1"));
    expect(res.status).toBe(400); // reached body validation
  });

  it("lets an admin past the guard without a membership", async () => {
    signIn(["ADMIN"]);
    const res = await brandingPatch(req(null), params("c1"));
    expect(res.status).toBe(400);
    expect(h.membershipFind).not.toHaveBeenCalled();
  });

  it("still refuses a non-member with 403", async () => {
    signIn();
    teamRole(null);
    const res = await brandingPatch(req({ brandColor: "#112233" }), params("c1"));
    expect(res.status).toBe(403);
  });
});

describe("POST /api/updates/[id]/comments", () => {
  it("refuses a VIEWER with 403", async () => {
    signIn();
    teamRole("VIEWER");
    const res = await commentPost(req({ body: "hello" }), params("up1"));
    expect(res.status).toBe(403);
  });

  it("lets a MEMBER past the guard", async () => {
    signIn();
    teamRole("MEMBER");
    const res = await commentPost(req({ body: "" }), params("up1"));
    expect(res.status).toBe(400); // reached body validation
  });
});

describe("POST /api/companies/[id]/scenarios", () => {
  it("refuses a VIEWER with 403 and creates nothing", async () => {
    signIn();
    teamRole("VIEWER");
    const res = await scenarioPost(req({}), params("c1"));
    expect(res.status).toBe(403);
    expect(h.scenarioCreate).not.toHaveBeenCalled();
  });

  it("lets an OWNER create", async () => {
    signIn();
    teamRole("OWNER");
    h.scenarioCreate.mockResolvedValue({ id: "s1" });
    const res = await scenarioPost(req({}), params("c1"));
    expect(res.status).toBeLessThan(300);
    expect(h.scenarioCreate).toHaveBeenCalled();
  });
});

describe("POST /api/links", () => {
  beforeEach(() => {
    h.updateFindMany.mockResolvedValue([{ id: "up1", sentAt: new Date("2026-01-01"), company: { id: "c1" } }]);
  });

  it("only counts memberships with a write role", async () => {
    signIn();
    h.membershipFindMany.mockResolvedValue([]); // a VIEWER row is filtered out by the query
    const res = await linkPost(req({ updateIds: ["up1"] }));
    expect(res.status).toBe(403);
    expect(h.linkCreate).not.toHaveBeenCalled();
    const where = h.membershipFindMany.mock.calls[0][0].where;
    expect(where.role).toEqual({ in: ["OWNER", "MEMBER"] });
  });

  it("lets a MEMBER create a link", async () => {
    signIn();
    h.membershipFindMany.mockResolvedValue([{ companyId: "c1", role: "MEMBER" }]);
    h.linkCreate.mockResolvedValue({ id: "l1" });
    const res = await linkPost(req({ updateIds: ["up1"] }));
    expect(res.status).toBe(201);
  });
});
