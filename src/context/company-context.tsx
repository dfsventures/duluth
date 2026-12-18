"use client";

import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { useSession } from "next-auth/react";
import { canWriteCompany } from "@/lib/company-roles";

export interface Company {
  id: string;
  name: string;
  logo: string | null;
  sector: string | null;
  geography: string | null;
  fundingStage: string | null;
  description: string | null;
  membershipRole?: string;
  // Part 16, WS40 — "DILIGENCE" | "ACTIVE". GET /api/companies already
  // spreads every Company field, so this is a type-only addition.
  stage?: string;
}

interface CompanyContextValue {
  companies: Company[];
  selectedCompany: Company | null;
  setSelectedCompanyId: (id: string) => void;
  loading: boolean;
  /**
   * False when the signed-in founder's team role on the selected company is
   * read only (VIEWER). Used to hide write controls; the server enforces it.
   */
  canWrite: boolean;
}

const CompanyContext = createContext<CompanyContextValue>({
  companies: [],
  selectedCompany: null,
  setSelectedCompanyId: () => {},
  loading: true,
  canWrite: true,
});

const STORAGE_KEY = "molly_selected_company_id";

export function CompanyProvider({ children }: { children: ReactNode }) {
  const { data: session, status } = useSession();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (status !== "authenticated") return;

    // Skip for pure admins — they don't use the founder company context
    const roles = (session?.user?.roles as string[] | undefined) ?? [];
    if (roles.includes("ADMIN") && !roles.includes("FOUNDER")) {
      setLoading(false);
      return;
    }

    fetch("/api/companies")
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        const list: Company[] = data.data ?? data;
        setCompanies(list);

        const stored = localStorage.getItem(STORAGE_KEY);
        const valid = stored && list.some((c) => c.id === stored);
        setSelectedId(valid ? stored : (list[0]?.id ?? null));
      })
      .finally(() => setLoading(false));
  }, [status]);

  function setSelectedCompanyId(id: string) {
    setSelectedId(id);
    localStorage.setItem(STORAGE_KEY, id);
  }

  const selectedCompany = companies.find((c) => c.id === selectedId) ?? companies[0] ?? null;
  const isAdmin = ((session?.user?.roles as string[] | undefined) ?? []).includes("ADMIN");
  // No company yet (loading, or none) keeps today's behaviour; only a known
  // read-only role hides controls.
  const canWrite = isAdmin || !selectedCompany?.membershipRole || canWriteCompany(selectedCompany.membershipRole);

  return (
    <CompanyContext.Provider value={{ companies, selectedCompany, setSelectedCompanyId, loading, canWrite }}>
      {children}
    </CompanyContext.Provider>
  );
}

export function useCompany() {
  return useContext(CompanyContext);
}
