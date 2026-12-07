"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RichEditor } from "@/components/ui/rich-editor";
import { ComposerTopBar } from "@/components/composer/composer-top-bar";
import { ComposerTitleField } from "@/components/composer/composer-title-field";
import { ComposerDisclosure } from "@/components/composer/composer-disclosure";
import { useFlashMessage } from "@/lib/use-flash-message";
import { cn } from "@/lib/utils";
import { EDITOR_COLUMN } from "@/lib/editor-styles";
import { PageSkeleton } from "@/components/ui/skeleton";
import { buildUpdateMetricEntries } from "@/lib/update-metric-entries";

interface MetricDefinition {
  id: string;
  name: string;
  unit: string | null;
}

interface Company {
  id: string;
  name: string;
}

export default function AdminCreateUpdatePage() {
  const params = useParams();
  const router = useRouter();
  const { data: session } = useSession();
  const companyId = params.id as string;

  const [company, setCompany] = useState<Company | null>(null);
  const [metrics, setMetrics] = useState<MetricDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [, setMessage] = useFlashMessage();

  // Form state
  const [period, setPeriod] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [metricInputs, setMetricInputs] = useState<Record<string, string>>({});

  useEffect(() => {
    async function load() {
      try {
        // Fetch company info
        const companyRes = await fetch(`/api/companies/${companyId}`);
        if (!companyRes.ok) throw new Error("Failed to load company");
        const companyData = await companyRes.json();
        const c = companyData.data ?? companyData;
        setCompany({ id: c.id, name: c.name });

        // Fetch metric definitions
        const metricsRes = await fetch(`/api/companies/${companyId}/metrics`);
        if (metricsRes.ok) {
          const metricsData = await metricsRes.json();
          setMetrics(metricsData.data ?? metricsData ?? []);
        }
      } catch {
        setMessage({ type: "error", text: "Failed to load company data." });
      } finally {
        setLoading(false);
      }
    }

    load();
  }, [companyId, setMessage]);

  function updateMetricInput(metricId: string, value: string) {
    setMetricInputs((prev) => ({ ...prev, [metricId]: value }));
  }

  async function handleSubmit(status: "DRAFT" | "SENT") {
    if (!period.trim() || !title.trim()) {
      setMessage({ type: "error", text: "Period and title are required." });
      return;
    }

    setSubmitting(true);
    setMessage(null);

    try {
      // B-360: same shape as the founder composer (src/app/updates/new) —
      // the API reads `metrics`, each with a date.
      const metrics = buildUpdateMetricEntries(metricInputs, period);

      const res = await fetch(`/api/companies/${companyId}/updates`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          period: period.trim(),
          title: title.trim(),
          body: body.trim(),
          status,
          metrics,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error ?? "Failed to create update");
      }

      const result = await res.json().catch(() => null);
      const newUpdate = result?.data ?? result;

      setMessage({
        type: "success",
        text:
          status === "SENT"
            ? "Update sent successfully."
            : "Update saved as draft.",
      });

      // Part 47 (Q178 A): after Publish, the update's own page, where the figures list appears. Only while
      // the list is switched on (figuresAvailable), so with TEXT_FIGURES unset nothing changes.
      // Save as draft still goes back to the company page.
      router.push(
        status === "SENT" && newUpdate?.id && newUpdate.figuresAvailable
          ? `/updates/${newUpdate.id}?figures=1`
          : `/admin/companies/${companyId}`
      );
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to create update.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <AppShell width="narrow">
        <PageSkeleton />
      </AppShell>
    );
  }

  const canPublish = period.trim() !== "" && title.trim() !== "";

  return (
    <AppShell width="narrow">
      {/* Audit #8, #20: the back link sits in the sticky record header bar. */}
      <ComposerTopBar
        back={{ href: `/admin/companies/${companyId}`, label: "Company" }}
        draftLabel={company ? `Draft in ${company.name}` : "Draft"}
        secondaryActions={
          <Button variant="secondary" size="sm" disabled={submitting} onClick={() => handleSubmit("DRAFT")}>
            {submitting ? "Saving..." : "Save as draft"}
          </Button>
        }
        // Phone, new look (§6): Save as draft folds into ⋯.
        phoneMenuItems={[{ label: submitting ? "Saving..." : "Save as draft", onClick: () => handleSubmit("DRAFT"), disabled: submitting }]}
        publishLabel="Send update"
        onPublishClick={() => handleSubmit("SENT")}
        publishDisabled={!canPublish}
        publishing={submitting}
      />


      <div className={cn("mx-auto max-w-3xl", EDITOR_COLUMN)}>
        <ComposerTitleField title={title} onTitleChange={setTitle} period={period} onPeriodChange={setPeriod} />

        <RichEditor
          variant="chromeless"
          value={body}
          onChange={setBody}
          placeholder="Share progress, challenges, and plans…"
          companyId={companyId}
        />

        {metrics.length > 0 && (
          <ComposerDisclosure label="Details — metrics">
            <div>
              <p className="mb-3 text-sm font-medium">Metric Values for This Period</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {metrics.map((metric) => (
                  <Input
                    key={metric.id}
                    id={`metric-${metric.id}`}
                    label={`${metric.name}${metric.unit ? ` (${metric.unit})` : ""}`}
                    type="number"
                    step="any"
                    value={metricInputs[metric.id] ?? ""}
                    onChange={(e) => updateMetricInput(metric.id, e.target.value)}
                    placeholder="Enter value"
                  />
                ))}
              </div>
            </div>
          </ComposerDisclosure>
        )}
      </div>
    </AppShell>
  );
}
