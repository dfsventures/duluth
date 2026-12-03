"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ModalDialog } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { toast } from "@/lib/toast";
import { ownerLabel, readError, type Teammate } from "./types";

/**
 * B-173 rev 3 (WS181.5, Q168-A). The owner hands a pipeline entry to a teammate (an approved admin).
 * Opened from the Pipeline card's ⋯ menu and from the entry page; both show it to the owner only.
 */
export function HandOverDialog({
  memoId,
  title,
  version,
  ownerId,
  teammates,
  onClose,
  onDone,
}: {
  memoId: string;
  title: string;
  version: number;
  ownerId: string;
  teammates: Teammate[];
  onClose: () => void;
  onDone: () => void;
}) {
  const choices = teammates.filter((t) => t.id !== ownerId);
  const [to, setTo] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/memos/${memoId}/owner`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toUserId: to, expectedVersion: version }),
      });
      if (!res.ok) throw new Error(await readError(res, "Couldn't hand it over. Check your connection and try again."));
      const name = choices.find((t) => t.id === to);
      toast.success(`Handed "${title}" to ${name ? ownerLabel(name) : "your teammate"}.`);
      onDone();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't hand it over.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalDialog title="Hand over" onClose={onClose} size="sm">
      <div className="space-y-4">
        <Select id="hand-over-to" label="New owner" value={to} onChange={(e) => setTo(e.target.value)}>
          <option value="">Choose a teammate</option>
          {choices.map((t) => (
            <option key={t.id} value={t.id}>
              {ownerLabel(t)}
            </option>
          ))}
        </Select>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} loading={saving} disabled={!to}>
            Hand over
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}
