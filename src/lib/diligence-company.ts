// B-359 — which company /diligence should show for a founder with several
// companies. Molly reopens on the last-picked company, so a founder whose
// diligence company isn't the current one used to see "Failed to load
// diligence checklist" until they switched by hand.
//
// Pure and client-safe (no db import). Only looks at the founder's own
// company list from the company context — for a founder that list is
// built from their memberships (GET /api/companies), and entries without a
// membershipRole (the admin "all companies" list) are never picked, so this
// can only ever switch to a company the user is a member of. The diligence
// API still enforces requireCompanyAccess on top.

export interface DiligenceCompanyCandidate {
  id: string;
  stage?: string;
  membershipRole?: string;
}

/**
 * Returns the id of the company /diligence should switch to, or null to
 * keep the current selection. Switches only when the current company is
 * not in diligence and one of the user's member companies is (the first
 * in list order, i.e. the newest membership).
 */
export function pickDiligenceCompanyId(
  companies: DiligenceCompanyCandidate[],
  selected: DiligenceCompanyCandidate | null
): string | null {
  if (selected?.stage === "DILIGENCE") return null;
  const target = companies.find((c) => c.stage === "DILIGENCE" && !!c.membershipRole);
  if (!target || target.id === selected?.id) return null;
  return target.id;
}
