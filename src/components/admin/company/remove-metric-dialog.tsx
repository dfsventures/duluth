"use client";

// Part 46 (WS173.6): the trash icon on the admin Metrics tab asks why before
// removing, so Molly can remember "not a metric we track" or "same as …".

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { defaultRemoveChoice, type RemoveChoice } from "@/lib/metric-names";
import type { MetricDefinition } from "./types";

export function RemoveMetricDialog({
  metric,
  otherMetrics,
  companyName,
  busy,
  initialChoice,
  onCancel,
  onConfirm,
}: {
  metric: MetricDefinition;
  otherMetrics: MetricDefinition[];
  companyName: string | null;
  busy: boolean;
  /** Part 46 (WS177.3): the "Looks like fundraising" chip opens with "not tracked" selected. */
  initialChoice?: RemoveChoice;
  onCancel: () => void;
  onConfirm: (choice: RemoveChoice, sameAsId: string | null) => void;
}) {
  const [choice, setChoice] = useState<RemoveChoice>(() => initialChoice ?? defaultRemoveChoice(metric.values ?? []));
  const [sameAsId, setSameAsId] = useState<string>("");
  const count = metric.values?.length ?? 0;
  const figures = count === 1 ? "its 1 figure" : `its ${count} figures`;
  const canSameAs = otherMetrics.length > 0;
  const blocked = busy || (choice === "same_as" && !sameAsId);

  const options: { key: RemoveChoice; label: string; hint?: string }[] = [
    {
      key: "not_tracked",
      label: "It isn't a metric we track",
      // Promises what the filing filter (WS174) does now that MARGE_METRIC_FILTER is on for everyone.
      hint: `Molly won't add it again for ${companyName ?? "this company"} from an email.`,
    },
    ...(canSameAs
      ? [{ key: "same_as" as const, label: "It's the same as …", hint: "Figures sent under this name go to that metric from now on." }]
      : []),
    { key: "just_remove", label: "Just remove it" },
  ];

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onCancel()}>
      <DialogContent
        title={`Remove ${metric.name}?`}
        description={count === 0 ? "This deletes the metric. It has no figures." : `This deletes the metric and ${figures}.`}
      >
        <DialogBody>
          <fieldset>
            <legend className="sr-only">Why are you removing it?</legend>
            <div className="space-y-2">
              {options.map((o) => (
                <label
                  key={o.key}
                  className={cn(
                    "flex cursor-pointer items-start gap-3 rounded-md border border-border px-3 py-2.5 text-sm hover:bg-muted",
                    choice === o.key && "border-foreground/30 bg-muted"
                  )}
                >
                  <input
                    type="radio"
                    name="remove-metric-why"
                    className="mt-1"
                    checked={choice === o.key}
                    onChange={() => setChoice(o.key)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-foreground">{o.label}</span>
                    {o.hint && <span className="mt-0.5 block text-xs text-muted-foreground">{o.hint}</span>}
                  </span>
                </label>
              ))}
            </div>
            {choice === "same_as" && canSameAs && (
              <div className="mt-3">
                <Select
                  label="Same as"
                  value={sameAsId}
                  onChange={(e) => setSameAsId(e.target.value)}
                >
                  <option value="">Pick a metric</option>
                  {otherMetrics.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                      {m.unit ? ` (${m.unit})` : ""}
                    </option>
                  ))}
                </Select>
              </div>
            )}
          </fieldset>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="secondary" size="sm" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={blocked}
            onClick={() => onConfirm(choice, choice === "same_as" ? sameAsId : null)}
          >
            {busy ? "Removing..." : "Remove"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
