import { describe, it, expect, vi, beforeEach } from "vitest";

// POST /api/updates/[id]/comments: a length cap and a per-commenter hourly limit. Mocked
// db/auth/email/rate-limit, synthetic data only.

vi.mock("@/lib/auth-guard", () => {
  const access = vi.fn();
  return { requireCompanyAccess: access, requireCompanyWriteAccess: access };
});
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendCommentNotificationEmail: vi.fn(() => Promise.resolve()) }));

const mockUpdateFind = vi.fn();
const mockCommentCreate = vi.fn();
vi.mock("@/lib/db", () => ({
  db: {
    update: { findUnique: (...a: unknown[]) => mockUpdateFind(...a) },
    comment: { create: (...a: unknown[]) => mockCommentCreate(...a) },
    userCompanyMembership: { findMany: vi.fn(() => Promise.resolve([])) },
    user: { findMany: vi.fn(() => Promise.resolve([])) },
  },
}));

import { requireCompanyAccess } from "@/lib/auth-guard";
import { checkRateLimit } from "@/lib/rate-limit";
import { POST } from "@/app/api/updates/[id]/comments/route";

const FOUNDER = { id: "f-1", name: "F", roles: ["FOUNDER"] };
const req = (body: unknown) => new Request("https://molly.example/api/updates/u1/comments", { method: "POST", body: JSON.stringify(body) });
const params = { params: Promise.resolve({ id: "u1" }) };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireCompanyAccess).mockResolvedValue({ user: FOUNDER, error: null } as any);
  vi.mocked(checkRateLimit).mockResolvedValue(true);
  mockUpdateFind.mockResolvedValue({ companyId: "c1", title: "T", period: "Q1", company: { name: "Acme" } });
  mockCommentCreate.mockResolvedValue({ id: "cm1" });
});

describe("POST /api/updates/[id]/comments limits", () => {
  it("accepts a comment of exactly 5,000 characters, trimmed", async () => {
    const res = await POST(req({ body: `  ${"a".repeat(5000)}  ` }), params);
    expect(res.status).toBe(201);
    expect(mockCommentCreate.mock.calls[0][0].data.body).toBe("a".repeat(5000));
    expect(checkRateLimit).toHaveBeenCalledWith("comment", "f-1", 30);
  });

  it("refuses a comment over 5,000 characters with a 400, before counting it", async () => {
    const res = await POST(req({ body: "a".repeat(5001) }), params);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Comments can be up to 5,000 characters.");
    expect(mockCommentCreate).not.toHaveBeenCalled();
    expect(checkRateLimit).not.toHaveBeenCalled();
  });

  it("returns 429 and saves nothing when the commenter is over the hourly limit", async () => {
    vi.mocked(checkRateLimit).mockResolvedValue(false);
    const res = await POST(req({ body: "hello" }), params);
    expect(res.status).toBe(429);
    expect(mockCommentCreate).not.toHaveBeenCalled();
  });

  it("still refuses an empty comment as before", async () => {
    const res = await POST(req({ body: "   " }), params);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Comment body is required");
  });
});
