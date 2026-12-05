"use client";

// Part 46 (WS177): Settings → "Not tracked as metrics". Names Molly won't
// create as metrics at any company: set here, or learned from admins removing
// the same name as "not a metric" at two or more companies. The built-in
// fundraising list is shown read-only.

import { useCallback, useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TableSkeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/utils";

interface Entry {
  id: string | null;
  key: string;
  name: string;
  scope: "portfolio" | "learned";
  companyCount: number | null;
  addedBy: string | null;
  createdAt: string;
}

interface Data {
  entries: Entry[];
  builtIn: { rule: string; examples: string[] };
}

const ROW =
  "flex items-center justify-between gap-3 rounded-md border border-border bg-muted/50 px-4 py-2.5 v2:min-h-[52px] v2:rounded-none v2:border-0 v2:border-b v2:border-row-divider v2:bg-transparent v2:px-0 v2:py-2";
const GROUP = "mb-2 text-xs font-medium text-muted-foreground uppercase tracking-wide v2:text-meta v2:normal-case v2:tracking-normal";

function scopeText(e: Entry): string {
  if (e.scope === "learned") return `Learned from ${e.companyCount} companies`;
  return "Every company";
}

function metaText(e: Entry): string {
  const parts = [scopeText(e)];
  if (e.addedBy) parts.push(`added by ${e.addedBy}`);
  parts.push(formatDate(e.createdAt));
  return parts.join(" · ");
}

export function MetricNameRulesPanel() {
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/metric-name-rules");
      if (!res.ok) throw new Error();
      setData(await res.json());
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function post(name: string, kind: "not_tracked" | "tracked") {
    const res = await fetch("/api/admin/metric-name-rules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, kind }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new Error(body?.error ?? "Something went wrong. Try again.");
    }
  }

  async function addName() {
    const name = newName.trim();
    if (!name) return;
    setAdding(true);
    setError(null);
    try {
      await post(name, "not_tracked");
      setNewName("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setAdding(false);
    }
  }

  async function trackAgain(e: Entry) {
    setBusyKey(e.key);
    setError(null);
    try {
      await post(e.name, "tracked");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusyKey(null);
    }
  }

  async function remove(e: Entry) {
    if (!e.id) return;
    setBusyKey(e.key);
    setError(null);
    try {
      const res = await fetch(`/api/admin/metric-name-rules?id=${encodeURIComponent(e.id)}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error ?? "Something went wrong. Try again.");
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusyKey(null);
    }
  }

  if (loadError && !data) {
    return <p className="text-xs text-destructive v2:text-body">Couldn&apos;t load the list. Reload the page to try again.</p>;
  }
  if (!data) return <TableSkeleton rows={3} cols={2} />;

  return (
    <div className="space-y-6">
      <div>
        <div className="flex gap-2">
          <input
            type="text"
            className="input-field flex-1 text-sm"
            aria-label="Add a name for every company"
            placeholder="Add a name for every company"
            value={newName}
            maxLength={200}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addName()}
          />
          <Button size="sm" variant="secondary" onClick={addName} disabled={adding || !newName.trim()} aria-label="Add name">
            <Plus aria-hidden="true" className="h-4 w-4" />
          </Button>
        </div>
        {error && <p className="mt-1.5 text-xs text-destructive">{error}</p>}
      </div>

      <div>
        {data.entries.length === 0 ? (
          <p className="text-xs text-muted-foreground v2:text-body">No names yet.</p>
        ) : (
          <ul className="space-y-2 v2:space-y-0">
            {data.entries.map((e) => (
              <li key={`${e.scope}:${e.key}`} className={ROW}>
                <div className="min-w-0">
                  <p className="break-words text-sm font-medium text-foreground">{e.name}</p>
                  <p className="text-xs text-muted-foreground">{metaText(e)}</p>
                </div>
                {e.scope === "learned" ? (
                  <Button size="sm" variant="secondary" onClick={() => trackAgain(e)} disabled={busyKey === e.key} className="shrink-0">
                    Track it again
                  </Button>
                ) : (
                  <button
                    type="button"
                    onClick={() => remove(e)}
                    disabled={busyKey === e.key}
                    aria-label={`Remove ${e.name}`}
                    title="Remove"
                    className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
                  >
                    <X aria-hidden="true" className="h-4 w-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <p className={GROUP}>Built in</p>
        <p className="text-xs text-muted-foreground v2:text-body">{data.builtIn.rule}</p>
        <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Built-in fundraising names">
          {data.builtIn.examples.map((x) => (
            <li key={x} className="rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground">
              {x}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
