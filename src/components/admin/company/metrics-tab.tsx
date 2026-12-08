"use client";

import { useState } from "react";
import { BarChart3, Minus, Plus, Trash2, TrendingDown, TrendingUp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { MetricChart } from "@/components/ui/metric-chart";
import { formatFigureDate } from "@/lib/utils";
import { useConfirm } from "@/components/ui/confirm-dialog";
import type { FlashMessage } from "@/lib/use-flash-message";
import { isFundraisingName, removeRequestBody, type RemoveChoice } from "@/lib/metric-names";
import { RemoveMetricDialog } from "./remove-metric-dialog";
import type { MetricDefinition } from "./types";

function getTrend(values: { value: number; date: string }[]) {
  if (values.length < 2) return "flat";
  const sorted = [...values].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  if (sorted[0].value > sorted[1].value) return "up";
  if (sorted[0].value < sorted[1].value) return "down";
  return "flat";
}

function TrendIcon({ trend }: { trend: string }) {
  if (trend === "up") return <TrendingUp className="h-4 w-4 text-tone-sage-ink" />;
  if (trend === "down") return <TrendingDown className="h-4 w-4 text-tone-clay-ink" />;
  return <Minus className="h-4 w-4 text-muted-foreground" />;
}

export function MetricsTab({
  companyId,
  companyName = null,
  metrics,
  setMetrics,
  reloadMetrics,
  setMessage,
}: {
  companyId: string;
  companyName?: string | null;
  metrics: MetricDefinition[];
  setMetrics: React.Dispatch<React.SetStateAction<MetricDefinition[]>>;
  reloadMetrics: () => Promise<void>;
  setMessage: (m: FlashMessage | null) => void;
}) {
  const [showAddMetric, setShowAddMetric] = useState(false);
  const [newMetricName, setNewMetricName] = useState("");
  const [newMetricUnit, setNewMetricUnit] = useState("");
  const [addingMetric, setAddingMetric] = useState(false);
  const [deletingMetricId, setDeletingMetricId] = useState<string | null>(null);
  const [removing, setRemoving] = useState<MetricDefinition | null>(null);
  const [forgettingRuleId, setForgettingRuleId] = useState<string | null>(null);
  const [deletingValueId, setDeletingValueId] = useState<string | null>(null);
  const confirm = useConfirm();

  // B-370: delete one figure; the metric and its other figures stay. Reloads so the chart, the table
  // and the latest value all redraw.
  async function handleDeleteValue(metricId: string, valueId: string) {
    if (!(await confirm({ title: "Delete this figure", description: "This cannot be undone.", confirmLabel: "Delete figure" }))) return;
    setDeletingValueId(valueId);
    try {
      const res = await fetch(`/api/companies/${companyId}/metrics/definitions/${metricId}/values/${valueId}`, { method: "DELETE" });
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error ?? "Failed to delete figure");
      }
      await reloadMetrics();
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to delete figure.",
      });
    } finally {
      setDeletingValueId(null);
    }
  }

  async function handleAddMetric() {
    if (!newMetricName.trim()) return;
    setAddingMetric(true);
    try {
      const res = await fetch(`/api/companies/${companyId}/metrics`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newMetricName.trim(),
          unit: newMetricUnit.trim() || null,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error ?? "Failed to add metric");
      }
      setNewMetricName("");
      setNewMetricUnit("");
      setShowAddMetric(false);
      await reloadMetrics();
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to add metric.",
      });
    } finally {
      setAddingMetric(false);
    }
  }

  async function handleDeleteMetric(metricId: string, choice: RemoveChoice, sameAsId: string | null) {
    setDeletingMetricId(metricId);
    try {
      const body = removeRequestBody(choice, sameAsId);
      const res = await fetch(
        `/api/companies/${companyId}/metrics/definitions/${metricId}`,
        body
          ? { method: "DELETE", headers: { "Content-Type": "application/json" }, body }
          : { method: "DELETE" }
      );
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error ?? "Failed to delete metric");
      }
      setRemoving(null);
      setMetrics((prev) => prev.filter((m) => m.id !== metricId));
      // "Same as" moves figures onto the kept metric, so reload its history.
      if (choice === "same_as") await reloadMetrics();
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to delete metric.",
      });
    } finally {
      setDeletingMetricId(null);
    }
  }

  // Part 46 (WS176): forget an "Also called" name; the next email with it
  // creates a new metric again.
  async function handleForgetName(metricId: string, ruleId: string) {
    setForgettingRuleId(ruleId);
    try {
      const res = await fetch(`/api/companies/${companyId}/metrics/name-rules/${ruleId}`, { method: "DELETE" });
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error ?? "Failed to forget name");
      }
      setMetrics((prev) =>
        prev.map((m) =>
          m.id === metricId ? { ...m, alsoCalled: (m.alsoCalled ?? []).filter((a) => a.id !== ruleId) } : m
        )
      );
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to forget name.",
      });
    } finally {
      setForgettingRuleId(null);
    }
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between v2:justify-end">
        <h3 className="font-semibold v2:hidden">Metrics</h3>
        {!showAddMetric && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setShowAddMetric(true)}
          >
            <Plus className="mr-2 h-3.5 w-3.5" />
            Add Metric
          </Button>
        )}
      </div>

      {showAddMetric && (
        <Card className="mb-4">
          <CardContent className="pt-4">
            <p className="mb-3 text-sm font-medium">New Metric Definition</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                id="metric-name"
                label="Name"
                value={newMetricName}
                onChange={(e) => setNewMetricName(e.target.value)}
                placeholder="e.g. MRR, Active Users"
              />
              <Input
                id="metric-unit"
                label="Unit (optional)"
                value={newMetricUnit}
                onChange={(e) => setNewMetricUnit(e.target.value)}
                placeholder="e.g. USD, %, count"
              />
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setShowAddMetric(false);
                  setNewMetricName("");
                  setNewMetricUnit("");
                }}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={addingMetric || !newMetricName.trim()}
                onClick={handleAddMetric}
              >
                {addingMetric ? "Adding..." : "Add Metric"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {metrics.length === 0 ? (
        <EmptyState
          icon={<BarChart3 className="h-8 w-8" />}
          title="No metrics defined"
          description="Add metric definitions to track key performance indicators."
        />
      ) : (
        <div className="space-y-4">
          {metrics.map((metric) => {
            const sortedValues = [...(metric.values ?? [])].sort(
              (a, b) =>
                new Date(b.date).getTime() - new Date(a.date).getTime()
            );
            const latestValue = sortedValues.length > 0 ? sortedValues[0] : null;
            const trend = getTrend(metric.values ?? []);

            return (
              <Card key={metric.id}>
                <CardHeader>
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <CardTitle className="text-base">
                        {metric.name}
                        {metric.unit && (
                          <span className="ml-1 text-sm font-normal text-muted-foreground">
                            ({metric.unit})
                          </span>
                        )}
                        {isFundraisingName(metric.name) && (
                          // Part 46 (WS177.3): a hint only; nothing changes until an admin removes it.
                          <span className="ml-2 inline-block whitespace-nowrap rounded-full border border-border px-2 py-0.5 align-middle text-xs font-normal text-muted-foreground">
                            Looks like fundraising
                          </span>
                        )}
                      </CardTitle>
                      {metric.alsoCalled && metric.alsoCalled.length > 0 && (
                        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                          <span>Also called:</span>
                          {metric.alsoCalled.map((alias) => (
                            <span key={alias.id}>
                              {alias.name}
                              <button
                                type="button"
                                onClick={() => handleForgetName(metric.id, alias.id)}
                                disabled={forgettingRuleId === alias.id}
                                className="ml-0.5 inline-block rounded p-0.5 align-middle hover:text-foreground disabled:opacity-40"
                                title="Forget this name"
                                aria-label={`Forget “${alias.name}” as a name for ${metric.name}`}
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </span>
                          ))}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      {latestValue && (
                        <span className="whitespace-nowrap text-lg font-semibold">
                          {latestValue.value}
                          {metric.unit ? ` ${metric.unit}` : ""}
                        </span>
                      )}
                      <TrendIcon trend={trend} />
                      <button
                        type="button"
                        onClick={() => setRemoving(metric)}
                        disabled={deletingMetricId === metric.id}
                        className="text-muted-foreground hover:text-destructive disabled:opacity-40"
                        title="Remove metric"
                        aria-label={`Remove ${metric.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <MetricChart
                    name={metric.name}
                    unit={metric.unit}
                    values={sortedValues.map((v) => ({
                      date: v.date,
                      value: Number(v.value),
                    }))}
                  />
                  {sortedValues.length > 0 && (
                    <table className="mt-4 w-full text-sm">
                      <thead>
                        <tr className="border-b text-left text-muted-foreground">
                          <th className="pb-2 font-medium">Date</th>
                          <th className="pb-2 text-right font-medium">Value</th>
                          <th className="w-8 pb-2" aria-hidden="true" />
                        </tr>
                      </thead>
                      <tbody>
                        {sortedValues.map((v, i) => (
                          <tr key={v.id ?? i} className="border-b last:border-0">
                            <td className="py-2">{formatFigureDate(v.date)}</td>
                            <td className="py-2 text-right font-medium">
                              {Number(v.value).toLocaleString()}
                              {metric.unit ? ` ${metric.unit}` : ""}
                            </td>
                            <td className="py-2 pl-3 text-right">
                              {v.id && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteValue(metric.id, v.id!)}
                                  disabled={deletingValueId === v.id}
                                  className="align-middle text-muted-foreground hover:text-destructive disabled:opacity-40"
                                  title="Delete figure"
                                  aria-label={`Delete the ${formatFigureDate(v.date)} figure for ${metric.name}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {removing && (
        <RemoveMetricDialog
          key={removing.id}
          metric={removing}
          otherMetrics={metrics.filter((m) => m.id !== removing.id)}
          companyName={companyName}
          busy={deletingMetricId === removing.id}
          initialChoice={isFundraisingName(removing.name) ? "not_tracked" : undefined}
          onCancel={() => setRemoving(null)}
          onConfirm={(choice, sameAsId) => handleDeleteMetric(removing.id, choice, sameAsId)}
        />
      )}
    </div>
  );
}
