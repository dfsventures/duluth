"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Upload,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { useCompany } from "@/context/company-context";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { DD_DOC_TYPES, AUTO_INTERNAL_DOC_TYPES, DILIGENCE_ANSWER_MAX_LENGTH } from "@/lib/constants";
import { formatDate } from "@/lib/utils";
import { uploadDocument } from "@/lib/upload-document";
import { RefreshCw } from "lucide-react";
import { useFlashMessage } from "@/lib/use-flash-message";
import { PageSkeleton } from "@/components/ui/skeleton";
import { V2_HEADING, V2_SECTIONS, V2_UNBOX } from "@/lib/founder-look";
import { pickDiligenceCompanyId } from "@/lib/diligence-company";

const RADIO_LABEL = "flex items-center gap-1.5 text-sm cursor-pointer v2:text-row max-md:v2:min-h-11 max-md:v2:gap-2";

// Part 16, WS40 — founder-facing DD checklist. Purpose-built (not a
// /setup-wizard extension, per F31 — that step's file input has no
// onChange handler wired up). Reuses the existing presigned-upload
// machinery (POST /api/documents/upload -> S3 PUT) already used by the
// admin company page. Non-blocking (Q55): reachable only from the
// sidebar/dashboard banner while stage === "DILIGENCE", never a gate.

interface Diligence {
  isUsIncorporated: boolean | null;
  isStellarEcosystem: boolean;
  stellarWhyText: string | null;
  stellarTimelineText: string | null;
  completedAt: string | null;
  stage: string;
  progress: { done: number; total: number };
  // Part 16, WS42 — name+date only, no download link. Sourced from this
  // route rather than GET /api/companies/[id]/documents, which (as of
  // WS42) filters isInternal docs out for every non-admin including the
  // founder who uploaded them — passport/bank_statements are always
  // isInternal, so this page can't rely on that list for its own upload
  // status without losing visibility into the founder's own uploads.
  documents: Record<string, { name: string; createdAt: string } | null>;
  // Every active passport, newest first — one per founder, so the
  // passport row lists them all instead of just the latest.
  passports: { name: string; createdAt: string }[];
}

export default function DiligencePage() {
  const router = useRouter();
  const { companies, selectedCompany, setSelectedCompanyId, loading: companyLoading } = useCompany();
  const companyId = selectedCompany?.id;
  // B-359: a founder with several companies may have reopened Molly on one
  // that isn't in diligence — switch to their member company that is,
  // before fetching anything.
  const switchToId = companyLoading ? null : pickDiligenceCompanyId(companies, selectedCompany);

  const [diligence, setDiligence] = useState<Diligence | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isUsIncorporated, setIsUsIncorporated] = useState<boolean | null>(null);
  const [stellarWhyText, setStellarWhyText] = useState("");
  const [stellarTimelineText, setStellarTimelineText] = useState("");
  const [saving, setSaving] = useState(false);
  const [, setMessage] = useFlashMessage();

  const [uploadingType, setUploadingType] = useState<string | null>(null);
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  // Part 35, WS94.3 (D3=B) — a failed upload's own file handle + message,
  // kept per doc-type slot so it survives beyond the transient `message`
  // banner (F86) and offers a one-click Retry with the same File.
  const [failedUploads, setFailedUploads] = useState<Record<string, { file: File; message: string }>>({});

  const loadDiligence = useCallback(async (id: string) => {
    const res = await fetch(`/api/companies/${id}/diligence`);
    if (!res.ok) throw new Error("Failed to load diligence checklist");
    const data: Diligence = await res.json();
    setDiligence(data);
    setIsUsIncorporated(data.isUsIncorporated);
    setStellarWhyText(data.stellarWhyText ?? "");
    setStellarTimelineText(data.stellarTimelineText ?? "");
  }, []);

  useEffect(() => {
    if (switchToId) setSelectedCompanyId(switchToId);
  }, [switchToId, setSelectedCompanyId]);

  useEffect(() => {
    if (companyLoading || switchToId) return;
    if (!companyId) {
      setLoading(false);
      return;
    }

    async function fetchAll(id: string) {
      try {
        await loadDiligence(id);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Something went wrong");
      } finally {
        setLoading(false);
      }
    }

    setLoading(true);
    setError(null);
    fetchAll(companyId);
  }, [companyId, companyLoading, switchToId, loadDiligence]);

  // Already promoted (or reached directly by URL) — nothing to do here.
  useEffect(() => {
    if (diligence && diligence.stage !== "DILIGENCE") {
      router.replace("/dashboard");
    }
  }, [diligence, router]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!companyId) return;

    setSaving(true);
    setMessage(null);
    try {
      const body: Record<string, unknown> = {};
      if (isUsIncorporated !== null) body.isUsIncorporated = isUsIncorporated;
      if (diligence?.isStellarEcosystem) {
        body.stellarWhyText = stellarWhyText;
        body.stellarTimelineText = stellarTimelineText;
      }

      const res = await fetch(`/api/companies/${companyId}/diligence`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error ?? "Failed to save");
      }
      const data: Diligence = await res.json();
      setDiligence(data);
      setMessage({ type: "success", text: "Saved." });
    } catch (err) {
      setMessage({ type: "error", text: err instanceof Error ? err.message : "Failed to save." });
    } finally {
      setSaving(false);
    }
  }

  async function handleUpload(docType: string, file: File) {
    if (!companyId) return;
    setUploadingType(docType);
    setMessage(null);
    try {
      await uploadDocument({
        companyId,
        file,
        docType,
        isInternal: AUTO_INTERNAL_DOC_TYPES.has(docType),
      });

      setFailedUploads((prev) => {
        const { [docType]: _removed, ...rest } = prev;
        return rest;
      });
      await loadDiligence(companyId);
      setMessage({ type: "success", text: `"${file.name}" uploaded successfully.` });
    } catch (err) {
      const text = err instanceof Error ? err.message : "Upload failed.";
      setMessage({ type: "error", text });
      setFailedUploads((prev) => ({ ...prev, [docType]: { file, message: text } }));
    } finally {
      setUploadingType(null);
      const input = fileInputRefs.current[docType];
      if (input) input.value = "";
    }
  }

  if (companyLoading || loading || switchToId) {
    return (
      <AppShell>
        <PageSkeleton />
      </AppShell>
    );
  }

  if (error) {
    return (
      <AppShell>
        <div className="flex flex-col items-center justify-center py-20">
          <AlertCircle className="mb-2 h-8 w-8 text-destructive" />
          <p className="text-sm text-destructive">{error}</p>
        </div>
      </AppShell>
    );
  }

  if (!companyId || !diligence) {
    return (
      <AppShell>
        <PageHeader title="Due Diligence" description="Nothing to review right now." />
      </AppShell>
    );
  }

  if (diligence.stage !== "DILIGENCE") {
    return null;
  }

  // New look (page types v1, Form): the 720 column; each card is a section on the page with a
  // hairline between, and the Yes/No choices are 44 tall on phones.
  return (
    <AppShell width="narrow">
      <PageHeader
        type="form"
        title="Due Diligence"
        description="A few documents and quick questions before we close — everything else in Molly is already yours to use."
      />

      <div className="mb-6 flex items-center gap-2 text-sm">
        {diligence.completedAt ? (
          <>
            <CheckCircle2 className="h-4 w-4 text-tone-sage-ink" />
            <span className="text-tone-sage-ink">All done. We&apos;re reviewing your documents and will be in touch soon.</span>
          </>
        ) : (
          <>
            <ClipboardCheck className="h-4 w-4 text-muted-foreground" />
            <span className="text-muted-foreground">
              {diligence.progress.done} of {diligence.progress.total} required items done
            </span>
          </>
        )}
      </div>


      <form onSubmit={handleSave} className={`space-y-6 ${V2_SECTIONS}`}>
        <Card>
          <CardHeader>
            <CardTitle>Incorporation</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm font-medium">Is the company incorporated in the US?</p>
            <div className="flex flex-wrap gap-3 max-md:v2:gap-6">
              <label className={RADIO_LABEL}>
                <input
                  type="radio"
                  name="isUsIncorporated"
                  checked={isUsIncorporated === true}
                  onChange={() => setIsUsIncorporated(true)}
                />
                Yes
              </label>
              <label className={RADIO_LABEL}>
                <input
                  type="radio"
                  name="isUsIncorporated"
                  checked={isUsIncorporated === false}
                  onChange={() => setIsUsIncorporated(false)}
                />
                No
              </label>
            </div>
          </CardContent>
        </Card>

        {diligence.isStellarEcosystem && (
          <Card>
            <CardHeader>
              <CardTitle>Stellar Ecosystem</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Textarea
                id="stellarWhyText"
                label="Why does this deal involve the Stellar ecosystem?"
                value={stellarWhyText}
                onChange={(e) => setStellarWhyText(e.target.value)}
                maxLength={DILIGENCE_ANSWER_MAX_LENGTH}
                rows={4}
              />
              <Textarea
                id="stellarTimelineText"
                label="What's the timeline for Stellar involvement?"
                value={stellarTimelineText}
                onChange={(e) => setStellarTimelineText(e.target.value)}
                maxLength={DILIGENCE_ANSWER_MAX_LENGTH}
                rows={4}
              />
            </CardContent>
          </Card>
        )}

        <div className="flex justify-end v2:pb-2">
          <Button type="submit" disabled={saving}>
            {saving ? "Saving..." : "Save"}
          </Button>
        </div>
      </form>

      <Card className={`mt-6 ${V2_UNBOX} v2:mt-8 v2:border-t v2:border-border v2:pt-8`}>
        <CardHeader>
          <CardTitle className={V2_HEADING}>Documents</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {DD_DOC_TYPES.map((docType) => {
            const existing = diligence.documents[docType.value] ?? null;
            const isPassport = docType.value === "passport";
            const shownFiles = isPassport ? diligence.passports : existing ? [existing] : [];
            const uploading = uploadingType === docType.value;
            const failed = failedUploads[docType.value] ?? null;
            return (
              <div
                key={docType.value}
                className="border-b border-border pb-4 last:border-0 last:pb-0 v2:border-row-divider"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-48 flex-1">
                    <p className="text-sm font-medium">
                      {isPassport ? "Founder Passports" : docType.label}
                      {isPassport && (
                        <span className="ml-1 text-xs font-normal text-muted-foreground">
                          — one per founder (required)
                        </span>
                      )}
                    </p>
                    {shownFiles.length > 0 ? (
                      shownFiles.map((f) => (
                        <p
                          key={`${f.name}-${f.createdAt}`}
                          className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          {f.name}
                          <span className="text-xs">&middot; {formatDate(f.createdAt)}</span>
                        </p>
                      ))
                    ) : (
                      <p className="mt-1 text-sm text-muted-foreground">No file uploaded yet.</p>
                    )}
                  </div>
                  <div className="shrink-0">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={uploading}
                      onClick={() => fileInputRefs.current[docType.value]?.click()}
                    >
                      <Upload className="mr-2 h-3.5 w-3.5" />
                      {uploading
                        ? "Uploading..."
                        : !existing
                          ? "Upload"
                          : isPassport
                            ? "Add another"
                            : "Replace"}
                    </Button>
                    <input
                      ref={(el) => {
                        fileInputRefs.current[docType.value] = el;
                      }}
                      type="file"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleUpload(docType.value, file);
                      }}
                    />
                  </div>
                </div>

                {/* Part 35, WS94.3 (D3=B) — persists across reloads-within-session,
                    unlike the transient `message` banner above (F86). */}
                {failed && (
                  <div className="mt-2 flex flex-wrap items-center gap-3 rounded-md bg-tone-clay px-3 py-2 text-sm text-tone-clay-ink">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span className="flex-1">
                      <span className="font-medium">{failed.file.name}</span> — {failed.message}
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={uploading}
                      onClick={() => handleUpload(docType.value, failed.file)}
                    >
                      <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                      Retry
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>
    </AppShell>
  );
}
