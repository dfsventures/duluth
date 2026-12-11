"use client";

import { useEffect, useState, type ReactNode } from "react";
import { X, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TableSkeleton } from "@/components/ui/skeleton";

// Part 50 (WS197.1): one panel for "Weekly digest recipients" and "Broadcast copies".
// The digest renders exactly as before; only the flag, label and extras URL differ.

type Flag = "receivesDigest" | "receivesBroadcastCopy";

interface AdminUser {
  id: string;
  name: string | null;
  email: string;
  status?: string;
  receivesDigest: boolean;
  receivesBroadcastCopy?: boolean;
}

interface ExtraRecipient {
  id: string;
  email: string;
}

export function RecipientsPanel(props: {
  flag: Flag;
  tickLabel: string;
  extrasUrl: string;
  /** Hide admins whose status isn't APPROVED (broadcast copies, JC-BCC-C). */
  approvedOnly?: boolean;
  /** Lines under the list; gets the live counts so it can say when nobody is on it. */
  footer?: (state: { tickedCount: number; extrasCount: number }) => ReactNode;
}) {
  const { flag, tickLabel, extrasUrl, approvedOnly, footer } = props;
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [extras, setExtras] = useState<ExtraRecipient[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [newEmail, setNewEmail] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    Promise.all([
      fetch("/api/admin/users").then((r) => r.json()),
      fetch(extrasUrl).then((r) => r.json()),
    ])
      .then(([a, e]) => {
        setAdmins(approvedOnly ? (a as AdminUser[]).filter((u) => u.status === "APPROVED") : a);
        setExtras(e);
      })
      .finally(() => setLoading(false));
  }, [extrasUrl, approvedOnly]);

  async function toggleAdmin(userId: string, value: boolean) {
    setSaving(userId);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [flag]: value }),
      });
      if (res.ok) {
        setAdmins((prev) =>
          prev.map((u) => (u.id === userId ? { ...u, [flag]: value } : u))
        );
      }
    } finally {
      setSaving(null);
    }
  }

  async function addExtra() {
    if (!newEmail.trim()) return;
    setAdding(true);
    setAddError(null);
    try {
      const res = await fetch(extrasUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: newEmail.trim() }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setAddError(body?.error ?? "Failed to add");
        return;
      }
      const recipient = await res.json();
      setExtras((prev) => [...prev, recipient]);
      setNewEmail("");
    } finally {
      setAdding(false);
    }
  }

  async function removeExtra(id: string) {
    await fetch(`${extrasUrl}/${id}`, { method: "DELETE" });
    setExtras((prev) => prev.filter((e) => e.id !== id));
  }

  if (loading) {
    return <TableSkeleton rows={3} cols={2} />;
  }

  return (
    <div className="space-y-5">
      {/* Admin users */}
      {admins.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-medium text-muted-foreground uppercase tracking-wide v2:text-meta v2:normal-case v2:tracking-normal">Team admins</p>
          <ul className="space-y-2 v2:space-y-0">
            {admins.map((u) => (
              <li
                key={u.id}
                className="flex items-center justify-between gap-3 rounded-md border border-border bg-muted/50 px-4 py-2.5 v2:min-h-[52px] v2:rounded-none v2:border-0 v2:border-b v2:border-row-divider v2:bg-transparent v2:px-0 v2:py-2"
              >
                <div>
                  <p className="text-sm font-medium text-foreground">{u.name ?? u.email}</p>
                  {u.name && <p className="text-xs text-muted-foreground">{u.email}</p>}
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground select-none">
                  <input
                    type="checkbox"
                    checked={!!u[flag]}
                    disabled={saving === u.id}
                    onChange={(e) => toggleAdmin(u.id, e.target.checked)}
                    className="h-4 w-4 cursor-pointer accent-primary"
                  />
                  {tickLabel}
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Extra recipients */}
      <div>
        <p className="mb-2 text-xs font-medium text-muted-foreground uppercase tracking-wide v2:text-meta v2:normal-case v2:tracking-normal">Additional recipients</p>

        {extras.length > 0 && (
          <ul className="mb-3 space-y-2 v2:space-y-0">
            {extras.map((e) => (
              <li
                key={e.id}
                className="flex items-center justify-between gap-3 rounded-md border border-border bg-muted/50 px-4 py-2.5 v2:min-h-[52px] v2:rounded-none v2:border-0 v2:border-b v2:border-row-divider v2:bg-transparent v2:px-0 v2:py-2"
              >
                <span className="text-sm text-foreground">{e.email}</span>
                <button
                  onClick={() => removeExtra(e.id)}
                  aria-label={`Remove ${e.email}`}
                  className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex gap-2">
          <input
            type="email"
            className="input-field flex-1 text-sm"
            aria-label="Add a recipient's email"
            placeholder="name@example.com"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addExtra()}
          />
          <Button size="sm" variant="secondary" onClick={addExtra} disabled={adding || !newEmail.trim()} aria-label="Add recipient">
            <Plus aria-hidden="true" className="h-4 w-4" />
          </Button>
        </div>
        {addError && <p className="mt-1.5 text-xs text-destructive">{addError}</p>}
      </div>

      {footer?.({ tickedCount: admins.filter((u) => !!u[flag]).length, extrasCount: extras.length })}
    </div>
  );
}

export function DigestRecipientsPanel() {
  return <RecipientsPanel flag="receivesDigest" tickLabel="Receives digest" extrasUrl="/api/admin/digest-recipients" />;
}

/** Part 50 (WS197): who gets the [Copy] of every portfolio broadcast. `envSet` is presence only, never the value. */
export function BroadcastCopyRecipientsPanel({ envSet }: { envSet: boolean }) {
  return (
    <RecipientsPanel
      flag="receivesBroadcastCopy"
      tickLabel="Receives broadcast copy"
      extrasUrl="/api/admin/broadcast-copy-recipients"
      approvedOnly
      footer={({ tickedCount, extrasCount }) =>
        envSet ? (
          <p className="text-xs text-muted-foreground v2:text-body">
            Also sent to the address in the <span className="font-mono text-foreground">BROADCAST_COPY_EMAIL</span> setting.
          </p>
        ) : tickedCount === 0 && extrasCount === 0 ? (
          <p className="text-xs text-muted-foreground v2:text-body">Nobody gets a copy right now.</p>
        ) : null
      }
    />
  );
}
