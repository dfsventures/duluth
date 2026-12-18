"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Save,
  AlertCircle,
  CheckCircle2,
  Upload,
  Pencil,
  Globe,
  MapPin,
  ExternalLink,
  Building2,
  X,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { normalizeUrl } from "@/lib/utils";
import { webLinkHref } from "@/lib/web-link";
import { SectorCombobox } from "@/components/ui/sector-combobox";
import { useCompany } from "@/context/company-context";
import { ORG_NAME } from "@/lib/org";
import { PageSkeleton } from "@/components/ui/skeleton";
import { BrandingCard, type BrandingValues } from "@/components/company/branding-card";
import { logoPublicPath } from "@/lib/company-logo";
import { normalizeLogoPlate } from "@/lib/brand-theme";
import { CompanyLogo } from "@/components/share/company-brand";
import { V2_HEADING, V2_PANEL, V2_SECTIONS } from "@/lib/founder-look";

const FUNDING_STAGES = ["Pre-seed", "Seed", "Series A", "Series B+"];

interface CompanyFormData {
  name: string;
  description: string;
  website: string;
  sector: string;
  geography: string;
  fundingStage: string;
}

export default function CompanyProfilePage() {
  const router = useRouter();
  const { selectedCompany, loading: companyLoading, canWrite } = useCompany();
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [form, setForm] = useState<CompanyFormData>({
    name: "",
    description: "",
    website: "",
    sector: "",
    geography: "",
    fundingStage: "",
  });
  const [branding, setBranding] = useState<{
    values: BrandingValues;
    logoUrl: string | null;
    logoLuminance: number | null;
    logoSquare: boolean;
  } | null>(null);
  const [logoBusy, setLogoBusy] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [suggestBrandPlate, setSuggestBrandPlate] = useState(false);
  const [brandingKey, setBrandingKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editSnapshot, setEditSnapshot] = useState<CompanyFormData | null>(null);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (companyLoading) return;

    async function loadCompany() {
      try {
        if (!selectedCompany) {
          setLoading(false);
          return;
        }

        setCompanyId(selectedCompany.id);

        const detailRes = await fetch(`/api/companies/${selectedCompany.id}`);
        if (!detailRes.ok) throw new Error("Failed to load company details");
        const detail = await detailRes.json();
        const c = detail.data ?? detail;

        setForm({
          name: c.name ?? "",
          description: c.description ?? "",
          website: c.website ?? "",
          sector: c.sector ?? "",
          geography: c.geography ?? "",
          fundingStage: c.fundingStage ?? "",
        });
        setBranding({
          values: {
            brandColor: typeof c.brandColor === "string" ? c.brandColor : null,
            logoPlate: normalizeLogoPlate(c.logoPlate) ?? "LIGHT",
          },
          logoUrl: logoPublicPath(selectedCompany.id, c.logoWebKey),
          logoLuminance: typeof c.logoLuminance === "number" ? c.logoLuminance : null,
          logoSquare: !!c.logoWidth && !!c.logoHeight && c.logoWidth / c.logoHeight < 1.15,
        });
      } catch {
        setMessage({ type: "error", text: "Failed to load company data." });
      } finally {
        setLoading(false);
      }
    }

    loadCompany();
  }, [companyLoading, selectedCompany?.id]);

  function updateField(field: keyof CompanyFormData, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }));
    setMessage(null);
  }

  function startEditing() {
    setEditSnapshot({ ...form });
    setEditing(true);
    setMessage(null);
  }

  function cancelEditing() {
    if (editSnapshot) setForm(editSnapshot);
    setEditing(false);
    setMessage(null);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();

    if (!companyId) {
      setMessage({
        type: "error",
        text: "No company found. Please complete the setup wizard first.",
      });
      return;
    }

    if (!form.name.trim()) {
      setMessage({ type: "error", text: "Company name is required." });
      return;
    }

    setSaving(true);
    setMessage(null);

    const website = normalizeUrl(form.website);

    try {
      const res = await fetch(`/api/companies/${companyId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, website }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error ?? "Failed to save");
      }

      setForm((prev) => ({ ...prev, website }));
      setEditing(false);
      setMessage({ type: "success", text: "Company profile saved successfully." });
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save profile.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleLogoFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !companyId) return;
    setLogoError(null);
    if (file.size > 2 * 1024 * 1024) {
      setLogoError("This file is over 2 MB. Please upload a smaller logo.");
      return;
    }
    setLogoBusy(true);
    try {
      const body = new FormData();
      body.set("file", file);
      const res = await fetch(`/api/companies/${companyId}/logo`, { method: "POST", body });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? "Failed to upload logo");
      setBranding((b) =>
        b
          ? {
              ...b,
              logoUrl: data.logoUrl,
              logoLuminance: data.logoLuminance,
              logoSquare: !!data.logoWidth && !!data.logoHeight && data.logoWidth / data.logoHeight < 1.15,
            }
          : b
      );
      // A mostly-white logo vanishes on a white plate: pre-select "Your colour".
      setSuggestBrandPlate(
        typeof data.logoLuminance === "number" && data.logoLuminance > 0.85 && branding?.values.logoPlate === "LIGHT"
      );
      setBrandingKey((k) => k + 1);
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : "Failed to upload logo");
    } finally {
      setLogoBusy(false);
    }
  }

  async function handleLogoRemove() {
    if (!companyId) return;
    setLogoError(null);
    setLogoBusy(true);
    try {
      const res = await fetch(`/api/companies/${companyId}/logo`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to remove logo");
      setBranding((b) => (b ? { ...b, logoUrl: null, logoLuminance: null, logoSquare: false } : b));
      setSuggestBrandPlate(false);
      setBrandingKey((k) => k + 1);
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : "Failed to remove logo");
    } finally {
      setLogoBusy(false);
    }
  }

  if (loading) {
    return (
      <AppShell>
        <PageSkeleton />
      </AppShell>
    );
  }

  // New look (page types v1, Form): the 720 column; the summary sits on the raised tier with no
  // edge, and in edit mode each card is a section on the page with a hairline between.
  return (
    <AppShell width="narrow">
      <PageHeader
        type="form"
        title="Company Profile"
        description={`Manage your company information visible to the ${ORG_NAME} team.`}
      />

      {message && (
        <div
          className={`mb-6 flex items-center gap-2 rounded-md px-4 py-3 text-sm ${
            message.type === "success"
              ? "bg-tone-sage text-tone-sage-ink"
              : "bg-tone-clay text-tone-clay-ink"
          }`}
        >
          {message.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span className="flex-1">{message.text}</span>
          <button onClick={() => setMessage(null)} aria-label="Dismiss" className="v2:-my-2 v2:grid v2:h-8 v2:w-8 v2:place-items-center max-md:v2:h-11 max-md:v2:w-11">
            <X className="h-4 w-4 opacity-50 hover:opacity-100" />
          </button>
        </div>
      )}

      {!editing ? (
        /* ── View mode ── */
        <Card className={V2_PANEL}>
          <CardHeader>
            <div className="flex items-start justify-between v2:items-center">
              <CardTitle className={`flex items-center gap-3 ${V2_HEADING}`}>
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-100 text-primary-700">
                  <Building2 className="h-5 w-5" />
                </div>
                {form.name || "Your Company"}
              </CardTitle>
              {canWrite && (
                <Button variant="secondary" size="sm" onClick={startEditing}>
                  <Pencil className="mr-2 h-3.5 w-3.5" />
                  Edit
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {!companyId ? (
              <p className="text-sm text-muted-foreground">
                Your company profile hasn&apos;t been set up yet.{" "}
                <button
                  onClick={() => router.push("/setup-wizard")}
                  className="font-medium text-primary hover:underline"
                >
                  Complete setup
                </button>
              </p>
            ) : (
              <div className="space-y-3">
                {form.description && (
                  <p className="text-sm text-muted-foreground">
                    {form.description}
                  </p>
                )}
                <div className="flex flex-wrap gap-4 text-sm">
                  {form.sector && (
                    <Badge variant="neutral">{form.sector}</Badge>
                  )}
                  {form.geography && (
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <MapPin className="h-3.5 w-3.5" />
                      {form.geography}
                    </div>
                  )}
                  {form.fundingStage && (
                    <Badge variant="info">{form.fundingStage}</Badge>
                  )}
                  {webLinkHref(form.website) && (
                    <a
                      href={webLinkHref(form.website)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 text-primary hover:underline max-md:v2:-my-3 max-md:v2:min-h-11"
                    >
                      <Globe className="h-3.5 w-3.5" />
                      Website
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
                {!form.description &&
                  !form.sector &&
                  !form.geography &&
                  !form.fundingStage &&
                  !form.website && (
                    <p className="text-sm text-muted-foreground">
                      {canWrite
                        ? "No details filled in yet. Click Edit to complete your profile."
                        : "No details filled in yet."}
                    </p>
                  )}
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        /* ── Edit mode ── */
        <form onSubmit={handleSave} className={`space-y-6 ${V2_SECTIONS}`}>
          {/* Logo upload */}
          <Card>
            <CardHeader>
              <CardTitle>Company Logo</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-4">
                <div className="flex h-20 min-w-[5rem] items-center justify-center rounded-lg border-2 border-dashed border-muted-foreground/25 bg-muted px-2">
                  {branding?.logoUrl ? (
                    <CompanyLogo
                      name={form.name || "Company"}
                      logoUrl={branding.logoUrl}
                      plate={branding.values.logoPlate}
                      size="card"
                      square={branding.logoSquare}
                    />
                  ) : (
                    <Upload className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
                  )}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      className={`inline-flex h-8 max-md:v2:h-11 cursor-pointer items-center rounded-ctl border border-edge bg-btn2 px-3 text-[13px] font-medium text-foreground shadow-soft hover:bg-muted focus-within:ring-2 focus-within:ring-ring ${logoBusy ? "pointer-events-none opacity-50" : ""}`}
                    >
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        className="sr-only"
                        onChange={handleLogoFile}
                        disabled={logoBusy}
                        aria-label={branding?.logoUrl ? "Replace logo" : "Upload logo"}
                      />
                      {logoBusy ? "Working..." : branding?.logoUrl ? "Replace" : "Upload logo"}
                    </label>
                    {branding?.logoUrl && (
                      <Button type="button" variant="ghost" size="sm" onClick={handleLogoRemove} disabled={logoBusy}>
                        <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                        Remove
                      </Button>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    PNG, JPG, SVG or WebP, wider than tall works best. Max 2 MB, at least 256px.
                  </p>
                  {logoError && (
                    <p role="alert" className="mt-1 text-xs text-destructive">{logoError}</p>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Investor update branding (own save; buttons are type="button") */}
          {companyId && branding && (
            <BrandingCard
              key={brandingKey}
              suggestBrandPlate={suggestBrandPlate}
              companyId={companyId}
              companyName={form.name}
              initial={branding.values}
              logoUrl={branding.logoUrl}
              logoLuminance={branding.logoLuminance}
              logoSquare={branding.logoSquare}
              onSaved={(values) => setBranding((b) => (b ? { ...b, values } : b))}
            />
          )}

          {/* Company details */}
          <Card>
            <CardHeader>
              <CardTitle>Company Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Input
                id="name"
                label="Company Name"
                value={form.name}
                onChange={(e) => updateField("name", e.target.value)}
                placeholder="Your company name"
                required
              />

              <Textarea
                id="description"
                label="Description"
                value={form.description}
                onChange={(e) => updateField("description", e.target.value)}
                placeholder="Briefly describe what your company does..."
                rows={4}
              />

              <Input
                id="website"
                label="Website"
                type="text"
                value={form.website}
                onChange={(e) => updateField("website", e.target.value)}
                placeholder="yourcompany.com"
              />

              <SectorCombobox
                id="sector"
                label="Sector"
                value={form.sector}
                onChange={(v) => updateField("sector", v)}
              />

              <Input
                id="geography"
                label="Geography"
                value={form.geography}
                onChange={(e) => updateField("geography", e.target.value)}
                placeholder="e.g. Kenya, West Africa, Pan-African"
              />

              <Select id="fundingStage" label="Funding Stage" value={form.fundingStage} onChange={(e) => updateField("fundingStage", e.target.value)}>
                <option value="">Select a stage</option>
                {FUNDING_STAGES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </CardContent>
          </Card>

          <div className="flex justify-end gap-3 v2:border-t v2:border-border v2:pt-6">
            <Button
              type="button"
              variant="secondary"
              onClick={cancelEditing}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              <Save className="mr-2 h-4 w-4" />
              {saving ? "Saving..." : "Save Profile"}
            </Button>
          </div>
        </form>
      )}
    </AppShell>
  );
}
