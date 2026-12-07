import { describe, it, expect } from "vitest";
import { pickDiligenceCompanyId } from "@/lib/diligence-company";

// B-359 — /diligence switches a multi-company founder to their member
// company that is in diligence. Synthetic data only.

const active = { id: "acme", stage: "ACTIVE", membershipRole: "OWNER" };
const dd = { id: "acme-dd", stage: "DILIGENCE", membershipRole: "OWNER" };

describe("pickDiligenceCompanyId", () => {
  it("switches from an active company to the founder's diligence company", () => {
    expect(pickDiligenceCompanyId([active, dd], active)).toBe("acme-dd");
  });

  it("keeps the current company when it is already in diligence", () => {
    const dd2 = { id: "acme-dd-2", stage: "DILIGENCE", membershipRole: "MEMBER" };
    expect(pickDiligenceCompanyId([dd, dd2], dd2)).toBeNull();
  });

  it("keeps the current company when no member company is in diligence", () => {
    expect(pickDiligenceCompanyId([active, { id: "b", stage: "ACTIVE", membershipRole: "OWNER" }], active)).toBeNull();
  });

  it("never picks a company the user is not a member of (no membershipRole, e.g. the admin list)", () => {
    const notMember = { id: "other-dd", stage: "DILIGENCE" };
    expect(pickDiligenceCompanyId([active, notMember], active)).toBeNull();
  });

  it("picks the first diligence company in list order (newest membership)", () => {
    const older = { id: "older-dd", stage: "DILIGENCE", membershipRole: "OWNER" };
    expect(pickDiligenceCompanyId([active, dd, older], active)).toBe("acme-dd");
  });

  it("picks a diligence company when nothing is selected", () => {
    expect(pickDiligenceCompanyId([dd], null)).toBe("acme-dd");
  });

  it("does nothing for an empty list", () => {
    expect(pickDiligenceCompanyId([], null)).toBeNull();
  });
});
