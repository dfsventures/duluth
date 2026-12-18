import { describe, it, expect, vi, beforeEach } from "vitest";

// Website and profile link fields on companies and providers: http(s) only on save, and only
// http(s) values are shown as links. Mocked db/auth/audit, synthetic data only.

vi.mock("@/lib/auth-guard", () => {
  const access = vi.fn();
  return { requireAdmin: vi.fn(), requireAuth: vi.fn(), requireCompanyAccess: access, requireCompanyWriteAccess: access };
});
vi.mock("@/lib/audit", () => ({ logAdminAction: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));

const mockCompanyUpdate = vi.fn();
const mockCategoryFind = vi.fn();
const mockProviderFind = vi.fn();
const mockProviderCreate = vi.fn();
const mockProviderUpdate = vi.fn();
const mockEndorsementCreate = vi.fn();

vi.mock("@/lib/db", () => ({
  db: {
    company: { update: (...a: unknown[]) => mockCompanyUpdate(...a) },
    serviceCategory: { findUnique: (...a: unknown[]) => mockCategoryFind(...a) },
    serviceProvider: {
      findUnique: (...a: unknown[]) => mockProviderFind(...a),
      create: (...a: unknown[]) => mockProviderCreate(...a),
      update: (...a: unknown[]) => mockProviderUpdate(...a),
    },
    providerEndorsement: { create: (...a: unknown[]) => mockEndorsementCreate(...a) },
  },
}));

import { requireAdmin, requireAuth, requireCompanyAccess } from "@/lib/auth-guard";
import { auth } from "@/lib/auth";
import { webLinkHref } from "@/lib/web-link";
import { checkWebUrlField } from "@/lib/web-url-field";
import { PATCH as companyPatch } from "@/app/api/companies/[id]/route";
import { POST as providerSuggest } from "@/app/api/providers/route";
import { POST as adminProviderCreate } from "@/app/api/admin/providers/route";
import { PATCH as adminProviderPatch } from "@/app/api/admin/providers/[id]/route";

const ADMIN = { id: "admin-1", email: "admin@example.com", roles: ["ADMIN"] };
const FOUNDER = { id: "f-1", email: "f@example.com", roles: ["FOUNDER"] };
const OTHER_SCHEME = ["java", "script:x()"].join("");

const json = (body: unknown) => new Request("https://molly.example/api/x", { method: "POST", body: JSON.stringify(body) });
const params = (id = "id-1") => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.mocked(requireAdmin).mockResolvedValue({ user: ADMIN, error: null } as any);
  vi.mocked(requireAuth).mockResolvedValue({ user: FOUNDER, error: null } as any);
  vi.mocked(requireCompanyAccess).mockResolvedValue({ user: FOUNDER, error: null } as any);
  vi.mocked(auth).mockResolvedValue({ user: FOUNDER } as any);
  for (const m of [mockCompanyUpdate, mockCategoryFind, mockProviderFind, mockProviderCreate, mockProviderUpdate, mockEndorsementCreate]) m.mockReset();
  mockCompanyUpdate.mockResolvedValue({ id: "id-1" });
  mockCategoryFind.mockResolvedValue({ id: "cat-1" });
  mockProviderCreate.mockResolvedValue({ id: "p-1", name: "P" });
  mockProviderUpdate.mockResolvedValue({ id: "p-1" });
});

describe("webLinkHref", () => {
  it("links http(s) values only", () => {
    expect(webLinkHref("https://example.com")).toBe("https://example.com");
    expect(webLinkHref(" HTTP://example.com ")).toBe("HTTP://example.com");
    for (const v of [OTHER_SCHEME, "example.com", "data:text/html,x", "", null, undefined]) expect(webLinkHref(v as string), String(v)).toBeNull();
  });
});

describe("checkWebUrlField", () => {
  it("leaves unsent fields alone, clears blanks, accepts http(s), refuses the rest", () => {
    expect(checkWebUrlField(undefined)).toEqual({ ok: true, value: undefined });
    expect(checkWebUrlField(null)).toEqual({ ok: true, value: null });
    expect(checkWebUrlField("  ")).toEqual({ ok: true, value: null });
    expect(checkWebUrlField(" https://example.com ")).toEqual({ ok: true, value: "https://example.com" });
    for (const v of [OTHER_SCHEME, "example.com", "ftp://example.com", 5]) expect(checkWebUrlField(v).ok, String(v)).toBe(false);
  });
});

describe("PATCH /api/companies/[id] website", () => {
  it("refuses a non-http(s) website with a 400 and saves nothing", async () => {
    const res = await companyPatch(json({ website: OTHER_SCHEME }), params());
    expect(res.status).toBe(400);
    expect(mockCompanyUpdate).not.toHaveBeenCalled();
  });
  it("saves an https website, and clears a blank one", async () => {
    expect((await companyPatch(json({ website: "https://example.com", name: "Acme" }), params())).status).toBe(200);
    expect(mockCompanyUpdate.mock.calls[0][0].data).toEqual({ website: "https://example.com", name: "Acme" });
    await companyPatch(json({ website: "" }), params());
    expect(mockCompanyUpdate.mock.calls[1][0].data).toEqual({ website: null });
  });
  it("other fields save as before when no website is sent", async () => {
    await companyPatch(json({ description: "d" }), params());
    expect(mockCompanyUpdate.mock.calls[0][0].data).toEqual({ description: "d" });
  });
});

describe("provider routes website and LinkedIn", () => {
  const suggestion = { name: "P", categoryId: "cat-1", endorsementNote: "good" };
  it("founder suggestion refuses a non-http(s) link", async () => {
    expect((await providerSuggest(json({ ...suggestion, website: OTHER_SCHEME }))).status).toBe(400);
    expect((await providerSuggest(json({ ...suggestion, linkedin: OTHER_SCHEME }))).status).toBe(400);
    expect(mockProviderCreate).not.toHaveBeenCalled();
  });
  it("founder suggestion saves https links", async () => {
    mockProviderFind.mockResolvedValue({ id: "p-1", endorsements: [] });
    await providerSuggest(json({ ...suggestion, website: "https://example.com", linkedin: "" }));
    expect(mockProviderCreate.mock.calls[0][0].data).toMatchObject({ website: "https://example.com", linkedin: null });
  });
  it("admin create refuses a non-http(s) link", async () => {
    mockProviderFind.mockResolvedValue(null);
    expect((await adminProviderCreate(json({ name: "P", categoryId: "cat-1", linkedin: OTHER_SCHEME }))).status).toBe(400);
    expect(mockProviderCreate).not.toHaveBeenCalled();
  });
  it("admin edit refuses a non-http(s) link and leaves unsent links alone", async () => {
    mockProviderFind.mockResolvedValue({ id: "p-1", status: "VETTED" });
    expect((await adminProviderPatch(json({ website: OTHER_SCHEME }), params())).status).toBe(400);
    expect(mockProviderUpdate).not.toHaveBeenCalled();
    await adminProviderPatch(json({ name: "New" }), params());
    expect(mockProviderUpdate.mock.calls[0][0].data).toEqual({ name: "New" });
    await adminProviderPatch(json({ website: "", linkedin: "https://example.com/in/x" }), params());
    expect(mockProviderUpdate.mock.calls[1][0].data).toEqual({ website: null, linkedin: "https://example.com/in/x" });
  });
});
