"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ModalDialog } from "@/components/ui/dialog";
import { MEMO_DECISION_LABELS, MEMO_SOURCES } from "@/lib/memos";
import { PIPELINE_LIMITS } from "@/lib/pipeline";
import type { PipelineOutcome } from "@/lib/pipeline";
import { readError, type CompanyOption, type LinkTargets } from "./types";

export type Check = { name: string; outcome: PipelineOutcome } | null;
type RuledOut = { name: string; ids: string[] };
type CloseOutcome = Extract<PipelineOutcome, { kind: "possible_match" }>;

/**
 * WS184. What the latest check means for the typed name: `refused` (exact match or portfolio, Add disabled),
 * `close` (a note, Add stays enabled, Q172 A), and the `notSameAs` an Add would send: every entry the note
 * names, plus any named by an earlier note for this same name (JC-PL-O).
 */
export function dialogCheckState(check: Check, typed: string, ruledOut: RuledOut) {
  const name = typed.trim();
  const current = check && check.name === name ? check.outcome : null;
  const close: CloseOutcome | null = current?.kind === "possible_match" ? current : null;
  const refused = check && current && current.kind !== "created" && current.kind !== "possible_match" ? check : null;
  const notSameAs = [...new Set([...(ruledOut.name === name ? ruledOut.ids : []), ...(close?.matches.map((m) => m.memoId) ?? [])])];
  return { close, refused, notSameAs };
}

/** WS184 (Q172 A). Wording approved by Joseph; one line per close entry, then the "add it" line. */
export function CloseNote({ close }: { close: CloseOutcome }) {
  return (
    <div role="status" className="mt-2 space-y-1 text-sm text-tone-amber-ink">
      <ul className="space-y-1">
        {close.matches.map((m) => (
          <li key={m.memoId}>
            {`Is this ${m.name}${m.stage ? ` (${MEMO_DECISION_LABELS[m.stage]})` : ""}${m.private ? " (private)" : ""}? `}
            <Link href={`/admin/memos/${m.memoId}`} className="font-medium underline underline-offset-4">
              Open it.
            </Link>
          </li>
        ))}
      </ul>
      <p>{"If it's a different company, add it."}</p>
    </div>
  );
}

/** A typed name that is exactly one Molly company or deal-ledger row (case-insensitive) gives its id; anything else stays free text. */
function pickTarget(name: string, targets: LinkTargets): CompanyOption | null {
  const n = name.trim().toLowerCase();
  if (!n) return null;
  const hits = [...targets.companies, ...targets.ledger].filter((t) => t.name.trim().toLowerCase() === n);
  return hits.length === 1 ? hits[0] : null;
}

/**
 * B-173 rev 3 (WS181.3). Add a company to the pipeline in one step: it lands in Evaluating, shared
 * with the team, owned by the person adding it. As the name settles a dry run says whether the
 * company is already in the pipeline or the portfolio, and Add is disabled (JC-PL-I). A close name
 * (WS184) shows a note linking to the entry; Add stays enabled and means "a different company".
 */
export function AddCompanyDialog({ targets, onClose, onAdded }: { targets: LinkTargets; onClose: () => void; onAdded: (memoId: string) => void }) {
  const [name, setName] = useState("");
  const [source, setSource] = useState("");
  const [deckUrl, setDeckUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [check, setCheck] = useState<Check>(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [ruledOut, setRuledOut] = useState<{ name: string; ids: string[] }>({ name: "", ids: [] });
  const target = useMemo(() => pickTarget(name, targets), [name, targets]);
  const seq = useRef(0);

  const idBody = (t: CompanyOption | null) => (t ? (t.kind === "company" ? { companyId: t.id } : { ledgerId: t.id }) : {});

  // The duplicate check, 300 ms after typing stops. Only the latest answer counts.
  useEffect(() => {
    const trimmed = name.trim();
    setCheck(null);
    if (!trimmed) return;
    const token = ++seq.current;
    setChecking(true);
    const t = setTimeout(async () => {
      try {
        const res = await fetch("/api/admin/memos/pipeline", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ companyName: trimmed, ...idBody(target), dryRun: true }),
        });
        if (token !== seq.current) return;
        if (res.ok) {
          const data: { outcome: PipelineOutcome } = await res.json();
          setCheck({ name: trimmed, outcome: data.outcome });
        }
      } catch {
        /* the check is a help; Add still refuses a duplicate */
      } finally {
        if (token === seq.current) setChecking(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [name, target]);

  // WS184 (Q172 A): a close name is a note, not a refusal; Add stays enabled.
  const { close, refused, notSameAs } = dialogCheckState(check, name, ruledOut);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/admin/memos/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName: name.trim(),
          ...idBody(target),
          source: source || null,
          deckUrl: deckUrl.trim() || null,
          notes: notes.trim() || null,
          ...(notSameAs.length ? { notSameAs } : {}),
        }),
      });
      if (!res.ok) throw new Error(await readError(res, "Couldn't add the company. Check your connection and try again."));
      const data: { outcome: PipelineOutcome; memoId: string | null } = await res.json();
      if (data.outcome.kind !== "created" || !data.memoId) {
        // Someone added it meanwhile, or a new close entry appeared: show the new answer and stay open.
        if (data.outcome.kind === "possible_match") setRuledOut({ name: name.trim(), ids: notSameAs });
        setCheck({ name: name.trim(), outcome: data.outcome });
        return;
      }
      onAdded(data.memoId);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't add the company.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalDialog title="Add company" onClose={onClose} size="sm">
      <form onSubmit={add} className="space-y-4">
        <div>
          <Input
            id="add-company-name"
            label="Company"
            value={name}
            maxLength={PIPELINE_LIMITS.companyName}
            onChange={(e) => setName(e.target.value)}
            list="add-company-targets"
            autoComplete="off"
            autoFocus
            required
          />
          <datalist id="add-company-targets">
            {[...targets.companies, ...targets.ledger].map((t) => (
              <option key={`${t.kind}:${t.id}`} value={t.name} />
            ))}
          </datalist>
          {refused && (
            <p role="status" className="mt-2 text-sm text-tone-amber-ink">
              {refused.outcome.kind === "already_in_pipeline" ? (
                <>
                  {`${refused.name} is already in the pipeline${refused.outcome.stage ? ` (${MEMO_DECISION_LABELS[refused.outcome.stage]})` : ""}. `}
                  <Link href={`/admin/memos/${refused.outcome.memoId}`} className="font-medium underline underline-offset-4">
                    Open it.
                  </Link>
                </>
              ) : refused.outcome.kind === "in_portfolio" ? (
                `${refused.outcome.company.name} is in the portfolio.`
              ) : null}
            </p>
          )}
          {close && <CloseNote close={close} />}
        </div>
        <Select id="add-company-source" label="Source" value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="">Not set</option>
          {MEMO_SOURCES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>
        <Input
          id="add-company-deck"
          label="Deck link"
          value={deckUrl}
          maxLength={PIPELINE_LIMITS.url}
          onChange={(e) => setDeckUrl(e.target.value)}
          placeholder="https://"
          inputMode="url"
        />
        <Textarea id="add-company-notes" label="Notes" value={notes} maxLength={PIPELINE_LIMITS.notes} rows={3} onChange={(e) => setNotes(e.target.value)} />
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={saving} disabled={!name.trim() || !!refused || (checking && !check)}>
            Add
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}
