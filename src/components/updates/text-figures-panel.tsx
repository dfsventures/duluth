"use client";

// Part 47 (WS187.1). The confirm list for figures Molly read from an update's text. Shown on the update's
// page after a person publishes (auto) or from an admin's "Find figures". Nothing is saved without a tick.
import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { toast } from "@/lib/toast";
import { formatDate } from "@/lib/utils";
import type { FigureRow } from "@/lib/text-figure-actions";
import { TF, outcomeLabel, recordedToast } from "@/lib/text-figures-copy";
import { buildRecordPayload, initialEdit, type RowEdit } from "@/lib/text-figures-ui";

export interface PanelMetric {
  id: string;
  name: string;
  unit: string | null;
}

interface Props {
  updateId: string;
  companyMetrics: PanelMetric[];
  isAdmin: boolean;
  /** true right after publishing: an empty result just goes away; false (Find figures): a toast says so. */
  auto: boolean;
  onRecorded: () => void;
  onClose: () => void;
}

type Phase = { kind: "reading" } | { kind: "list"; rows: FigureRow[] } | { kind: "failed" } | { kind: "rate_limited" };

export function TextFiguresPanel({ updateId, companyMetrics, auto, onRecorded, onClose }: Props) {
  const [phase, setPhase] = useState<Phase>({ kind: "reading" });
  const [edits, setEdits] = useState<Record<string, RowEdit>>({});
  const [recording, setRecording] = useState(false);
  const started = useRef(false);

  const read = useCallback(async () => {
    setPhase({ kind: "reading" });
    try {
      const res = await fetch(`/api/updates/${updateId}/figures`, { method: "POST" });
      if (res.status === 429) return setPhase({ kind: "rate_limited" });
      if (res.status === 503 || res.status === 403) return onClose(); // switched off or no key: show nothing
      if (!res.ok) return setPhase({ kind: "failed" });
      const data = (await res.json()) as { figures: FigureRow[] };
      if (!data.figures?.length) {
        if (!auto) toast.info(TF.none);
        return onClose();
      }
      setEdits(Object.fromEntries(data.figures.map((r) => [r.key, initialEdit(r)])));
      setPhase({ kind: "list", rows: data.figures });
    } catch {
      setPhase({ kind: "failed" });
    }
  }, [updateId, auto, onClose]);

  useEffect(() => {
    if (started.current) return; // one read per opening (React strict mode mounts twice in dev)
    started.current = true;
    void read();
  }, [read]);

  if (phase.kind !== "list") return <FiguresStatusLine kind={phase.kind} onRetry={() => void read()} onClose={onClose} />;

  const rows = phase.rows;
  const payload = buildRecordPayload(rows, edits);
  const setEdit = (key: string, patch: Partial<RowEdit>) => setEdits((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));

  async function handleRecord() {
    setRecording(true);
    try {
      const res = await fetch(`/api/updates/${updateId}/figures/record`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ figures: payload }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(res.status === 429 ? TF.rateLimited : (data?.error ?? TF.failed));
        return; // the list stays as it was
      }
      toast.success(recordedToast(data.written ?? 0, data.skipped?.length ?? 0));
      onRecorded();
      onClose();
    } catch {
      toast.error(TF.failed);
    } finally {
      setRecording(false);
    }
  }

  return (
    <FiguresList
      rows={rows}
      edits={edits}
      companyMetrics={companyMetrics}
      recording={recording}
      onEdit={setEdit}
      onRecord={() => void handleRecord()}
      onClose={onClose}
    />
  );
}

/** Reading, failed (with Try again) and rate-limited lines. Presentational. */
export function FiguresStatusLine({ kind, onRetry, onClose }: { kind: "reading" | "failed" | "rate_limited"; onRetry: () => void; onClose: () => void }) {
  if (kind === "reading") {
    return (
      <p className="flex items-center gap-2 text-row text-muted-foreground" role="status">
        <Loader2 aria-hidden className="h-4 w-4 animate-spin" />
        {TF.reading}
      </p>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2" role="status">
      <span className="text-row text-muted-foreground">{kind === "failed" ? TF.failed : TF.rateLimited}</span>
      {kind === "failed" && (
        <Button variant="secondary" size="sm" className="max-md:min-h-11" onClick={onRetry}>
          {TF.tryAgain}
        </Button>
      )}
      <CloseButton onClick={onClose} />
    </div>
  );
}

interface ListProps {
  rows: FigureRow[];
  edits: Record<string, RowEdit>;
  companyMetrics: PanelMetric[];
  recording: boolean;
  onEdit: (key: string, patch: Partial<RowEdit>) => void;
  onRecord: () => void;
  onClose: () => void;
}

/** The tick list. Presentational: state lives in TextFiguresPanel. */
export function FiguresList({ rows, edits, companyMetrics, recording, onEdit: setEdit, onRecord, onClose }: ListProps) {
  const recordable = rows.filter((r) => r.tickable);
  const notRecordable = rows.filter((r) => !r.tickable);
  const payload = buildRecordPayload(rows, edits);
  const metricName = (id: string) => companyMetrics.find((m) => m.id === id)?.name ?? "";
  return (
    <section aria-labelledby="tf-title" className="rounded-lg border border-border bg-card p-3 md:p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="tf-title" className="font-sans text-base font-semibold text-foreground">
            {TF.title(rows.length)}
          </h2>
          <p className="mt-0.5 text-meta text-muted-foreground">{TF.line}</p>
        </div>
        <CloseButton onClick={onClose} />
      </div>

      {recordable.length > 0 && (
        <ul className="mt-3 border-y border-row-divider">
          {recordable.map((r) => {
            const e = edits[r.key];
            const chosen = e.recordAs ? metricName(e.recordAs) : "";
            return (
              <li key={r.key} className="border-b border-row-divider py-2.5 last:border-b-0">
                <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_6.5rem] md:items-center">
                  <label className="flex min-w-0 cursor-pointer items-center gap-3 max-md:min-h-11">
                    <input
                      type="checkbox"
                      checked={e.ticked}
                      onChange={() => setEdit(r.key, { ticked: !e.ticked })}
                      className="h-4 w-4 flex-none rounded border-border accent-primary"
                    />
                    <span className="min-w-0 truncate text-row font-medium text-foreground">{r.name}</span>
                  </label>
                  <div className="min-w-0 text-meta text-muted-foreground max-md:pl-7">
                    {outcomeLabel(chosen ? { kind: "adds_to", metricName: chosen } : r.outcome)}
                    {r.unitMismatch && <p className="text-tone-amber-ink">{TF.unitMismatch(r.unitMismatch.text, r.unitMismatch.metric)}</p>}
                  </div>
                  {/* Phone: value + unit and date on one line; desktop: two grid columns (md:contents). */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 max-md:pl-7 md:contents">
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="any"
                      inputMode="decimal"
                      aria-label={`${r.name} value`}
                      value={e.value}
                      onChange={(ev) => setEdit(r.key, { value: ev.target.value })}
                      className="input-field w-28 text-right tabular-nums max-md:min-h-11 md:w-32"
                    />
                    <span className="text-meta text-muted-foreground md:w-10">{r.unit ?? ""}</span>
                  </div>
                  <FigureDate value={e.date} onChange={(d) => setEdit(r.key, { date: d })} label={`${r.name} date`} />
                  </div>
                </div>
                {r.outcome.kind === "new_metric" && companyMetrics.length > 0 && (
                  <div className="mt-1.5 flex max-w-sm items-center gap-2 pl-7">
                    <span aria-hidden className="flex-none text-meta text-muted-foreground">{TF.recordAs}</span>
                    <Select
                      aria-label={`${TF.recordAs}: ${r.name}`}
                      value={e.recordAs}
                      onChange={(ev) => setEdit(r.key, { recordAs: ev.target.value })}
                      className="h-8 py-0 text-meta max-md:min-h-11"
                    >
                      <option value="">{TF.newMetricOption(r.name)}</option>
                      {companyMetrics.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                          {m.unit ? ` (${m.unit})` : ""}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
                <p className="mt-1 line-clamp-2 max-w-prose pl-7 text-xs leading-snug text-muted-foreground" title={r.quote}>
                  “{r.quote}”
                </p>
              </li>
            );
          })}
        </ul>
      )}

      {notRecordable.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-meta text-muted-foreground max-md:py-3.5">
            {TF.notRecorded(notRecordable.length)}
          </summary>
          <ul className="mt-1">
            {notRecordable.map((r) => (
              <li key={r.key} className="border-b border-row-divider py-2 last:border-b-0">
                <p className="text-row text-foreground">
                  {r.name} <span className="text-meta text-muted-foreground">· {r.written}</span>
                </p>
                <p className="text-meta text-muted-foreground">{outcomeLabel(r.outcome)}</p>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button size="sm" className="max-md:min-h-11" disabled={payload.length === 0 || recording} onClick={onRecord}>
          {TF.record(payload.length)}
        </Button>
        <Button variant="secondary" size="sm" className="max-md:min-h-11" disabled={recording} onClick={onClose}>
          {TF.notNow}
        </Button>
      </div>
    </section>
  );
}

function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label="Close"
      onClick={onClick}
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-ctl text-muted-foreground hover:bg-muted hover:text-foreground max-md:h-11 max-md:w-11"
    >
      <X aria-hidden className="h-4 w-4" />
    </button>
  );
}

/** The date as text until tapped, then a native date input ("Change date" on phones). */
function FigureDate({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const [open, setOpen] = useState(false);
  if (open) {
    return (
      <input
        type="date"
        aria-label={label}
        autoFocus
        value={value}
        onChange={(ev) => ev.target.value && onChange(ev.target.value)}
        onBlur={() => setOpen(false)}
        className="input-field w-40 max-md:min-h-11"
      />
    );
  }
  return (
    <div className="flex items-center gap-2 text-meta text-muted-foreground">
      <button type="button" onClick={() => setOpen(true)} className="hover:text-foreground max-md:min-h-11 md:whitespace-nowrap" aria-label={label}>
        {formatDate(`${value}T12:00:00Z`) /* noon UTC: the same calendar day in every time zone */}
      </button>
      <button type="button" onClick={() => setOpen(true)} className="text-primary underline-offset-4 hover:underline max-md:min-h-11 md:hidden">
        {TF.changeDate}
      </button>
    </div>
  );
}
