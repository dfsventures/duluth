"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent } from "@/components/ui/dialog";
import { htmlToPlainText } from "@/lib/plain-text";
import { formatFigureDate, formatPeriod } from "@/lib/utils";
import type { FigureSnapshot, HistoryEntry, RevisionField } from "@/lib/update-revisions";

/**
 * Part 49 (WS194). A published update's edit history, admins only (Q184 A). View only (Q186 A): who
 * changed what and when; "See changes" shows the old and new title, period, text (word diff on plain
 * text, JC-EH-J) and figures. Fetches fresh each time it opens.
 */

export type HistoryResponse = { published: { at: string; by: string | null } | null; entries: HistoryEntry[] };
type EditEntry = Extract<HistoryEntry, { kind: "edit" }>;

const LOAD_ERROR = "Couldn't load the history.";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n: number) => String(n).padStart(2, "0");
/** "9 Dec 2026" in the viewer's time zone. */
export const historyDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};
/** "9 Dec 2026, 14:05" in the viewer's time zone. */
export const historyTime = (iso: string) => {
  const d = new Date(iso);
  return `${historyDay(iso)}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const FIELD_WORD: Record<RevisionField, string> = { title: "title", period: "period", body: "text", figures: "figures" };

export function UpdateHistoryDialog({
  updateId,
  title,
  onClose,
  initial,
}: {
  updateId: string;
  title: string;
  onClose: () => void;
  /** Screenshots and tests only: skip the fetch and show this. */
  initial?: { data?: HistoryResponse; error?: boolean; selected?: number };
}) {
  const [data, setData] = useState<HistoryResponse | null>(initial?.data ?? null);
  const [loading, setLoading] = useState(!initial);
  const [error, setError] = useState(!!initial?.error);
  const [selected, setSelected] = useState<EditEntry | null>(() => {
    const e = initial?.selected !== undefined ? initial.data?.entries[initial.selected] : undefined;
    return e && e.kind === "edit" ? e : null;
  });

  useEffect(() => {
    if (initial) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/updates/${updateId}/history`);
        if (!res.ok) throw new Error(LOAD_ERROR);
        const body = (await res.json()) as HistoryResponse;
        if (!cancelled) setData(body);
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [updateId, initial]);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={title} description="Edit history" size="lg">
        <DialogBody>
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading history...</p>
          ) : error || !data ? (
            <p role="alert" className="text-sm text-destructive">
              {LOAD_ERROR}
            </p>
          ) : selected ? (
            <Changes entry={selected} onBack={() => setSelected(null)} />
          ) : (
            <HistoryList data={data} onSelect={setSelected} />
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

function HistoryList({ data, onSelect }: { data: HistoryResponse; onSelect: (e: EditEntry) => void }) {
  return (
    <ol className="space-y-2">
      {data.entries.map((e, i) => (
        <li key={`${e.kind}-${e.at}-${i}`} className="flex items-center justify-between gap-3 border border-border p-3">
          <div className="min-w-0">
            {e.kind === "edit" ? (
              <>
                <p className="text-sm font-medium">
                  Edited by {e.by} · {historyTime(e.at)}
                </p>
                <p className="text-xs text-muted-foreground">Changed: {e.changed.map((f) => FIELD_WORD[f]).join(", ")}</p>
              </>
            ) : e.kind === "edit_untracked" ? (
              <p className="text-sm">
                <span className="font-medium">
                  Edited by {e.by} · {historyTime(e.at)}
                </span>{" "}
                <span className="text-muted-foreground">— Details of this edit weren&apos;t kept.</span>
              </p>
            ) : e.kind === "figures_recorded" ? (
              <p className="text-sm">
                {e.by} recorded {e.count} {e.count === 1 ? "figure" : "figures"} from the text · {historyDay(e.at)}
              </p>
            ) : (
              <p className="text-sm">
                {e.by} deleted one of this update&apos;s figures on the Metrics page · {historyDay(e.at)}
              </p>
            )}
          </div>
          {e.kind === "edit" && (
            <Button size="sm" variant="secondary" className="shrink-0 max-md:min-h-11" onClick={() => onSelect(e)}>
              See changes
            </Button>
          )}
        </li>
      ))}
      {data.published && (
        <li className="border border-border p-3">
          <p className="text-sm font-medium">Published · {historyTime(data.published.at)}</p>
        </li>
      )}
    </ol>
  );
}

const ADDED = "rounded bg-acacia/15 px-0.5 text-tone-sage-ink";
const REMOVED = "rounded bg-laterite/15 px-0.5 text-tone-clay-ink line-through";

function Changes({ entry, onBack }: { entry: EditEntry; onBack: () => void }) {
  const has = (f: RevisionField) => entry.changed.includes(f);
  return (
    <div className="space-y-5">
      <Button size="sm" variant="ghost" onClick={onBack}>
        Back to history
      </Button>
      {has("title") && (
        <Field heading="Title">
          <BeforeAfter before={entry.title.before} after={entry.title.after} />
        </Field>
      )}
      {has("period") && (
        <Field heading="Period">
          <BeforeAfter before={formatPeriod(entry.period.before)} after={formatPeriod(entry.period.after)} />
        </Field>
      )}
      {has("body") && (
        <Field heading="Text">
          <p className="mb-2 text-xs text-muted-foreground">
            <mark className="bg-acacia/15 text-tone-sage-ink">added</mark>{" "}
            <mark className="bg-laterite/15 text-tone-clay-ink line-through">removed</mark>
          </p>
          <TextDiff before={entry.body.before} after={entry.body.after} />
        </Field>
      )}
      {has("figures") && (
        <Field heading="Figures">
          <FigureTable before={entry.figures.before} after={entry.figures.after} />
        </Field>
      )}
    </div>
  );
}

function Field({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-1.5 font-sans text-sm font-semibold text-foreground">{heading}</h3>
      {children}
    </section>
  );
}

function BeforeAfter({ before, after }: { before: string; after: string }) {
  return (
    <p className="break-words text-sm leading-relaxed">
      <mark className={REMOVED}>{before}</mark> <mark className={ADDED}>{after}</mark>
    </p>
  );
}

function TextDiff({ before, after }: { before: string; after: string }) {
  // Lazy-loaded as in the note and memo history dialogs, to keep `diff` out of the page's first load.
  const { diffWords } = require("diff") as typeof import("diff");
  const parts = diffWords(htmlToPlainText(before, 200_000), htmlToPlainText(after, 200_000));
  return (
    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
      {parts.map((part, i) =>
        part.added ? (
          <mark key={i} className={ADDED}>
            {part.value}
          </mark>
        ) : part.removed ? (
          <mark key={i} className={REMOVED}>
            {part.value}
          </mark>
        ) : (
          <span key={i}>{part.value}</span>
        )
      )}
    </p>
  );
}

const figureText = (f: FigureSnapshot) => `${f.value}${f.unit ? ` ${f.unit}` : ""}`;

/** One row per metric and day, before and after side by side; "(none)" where a figure was added or removed. */
export function figureRows(before: FigureSnapshot[], after: FigureSnapshot[]) {
  const rows = new Map<string, { name: string; date: string; before: FigureSnapshot[]; after: FigureSnapshot[] }>();
  const add = (f: FigureSnapshot, side: "before" | "after") => {
    const key = `${f.definitionId}|${f.date.slice(0, 10)}`;
    const row = rows.get(key) ?? { name: f.name, date: f.date, before: [], after: [] };
    row[side].push(f);
    rows.set(key, row);
  };
  before.forEach((f) => add(f, "before"));
  after.forEach((f) => add(f, "after"));
  return Array.from(rows.values())
    .sort((a, b) => a.name.localeCompare(b.name) || a.date.localeCompare(b.date))
    .map((r) => ({
      name: r.name,
      date: r.date,
      before: r.before.length ? r.before.map(figureText).join(", ") : "(none)",
      after: r.after.length ? r.after.map(figureText).join(", ") : "(none)",
    }));
}

function FigureTable({ before, after }: { before: FigureSnapshot[]; after: FigureSnapshot[] }) {
  const rows = figureRows(before, after);
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-xs text-muted-foreground">
          <th className="pb-1 font-normal" />
          <th className="pb-1 font-normal">Before</th>
          <th className="pb-1 font-normal">After</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const moved = r.before !== r.after;
          return (
            <tr key={`${r.name}-${r.date}`} className="border-t border-border align-baseline">
              <td className="py-1.5 pr-3">
                <span className="font-medium">{r.name}</span>
                <span className="block text-xs text-muted-foreground">{formatFigureDate(r.date)}</span>
              </td>
              <td className={`py-1.5 pr-3 ${moved ? "text-tone-clay-ink" : ""}`}>{r.before}</td>
              <td className={`py-1.5 ${moved ? "text-tone-sage-ink" : ""}`}>{r.after}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
