// Team (company membership) roles and what they may do. Pure, so both the
// server guard (src/lib/auth-guard.ts) and client screens can use it.
// VIEWER is read only; OWNER and MEMBER may change company data.

export type CompanyMembershipRole = "OWNER" | "MEMBER" | "VIEWER";

export const COMPANY_WRITE_ROLES: readonly CompanyMembershipRole[] = ["OWNER", "MEMBER"];

export function canWriteCompany(role: string | null | undefined): boolean {
  return !!role && (COMPANY_WRITE_ROLES as readonly string[]).includes(role);
}
