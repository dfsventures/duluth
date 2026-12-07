// B-360: the one payload shape POST /api/companies/[id]/updates reads for
// metric figures. Shared by the founder and admin "Create update" composers so
// they cannot drift apart again (the admin page once sent `metricValues`
// without a date and every figure was silently dropped).

export interface UpdateMetricEntry {
  metricDefinitionId: string;
  value: number;
  date: string;
}

export function buildUpdateMetricEntries(
  inputs: Record<string, string>,
  now: Date = new Date()
): UpdateMetricEntry[] {
  return Object.entries(inputs)
    .filter(([, val]) => val.trim() !== "")
    .map(([metricDefinitionId, value]) => ({
      metricDefinitionId,
      value: parseFloat(value),
      date: now.toISOString(),
    }));
}
