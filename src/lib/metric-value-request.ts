// The request a founder's Metrics page sends to record one figure (F180).
// It goes to POST /api/companies/[id]/metrics/definitions/[metricId]/values,
// which takes { value, date }. (It used to post to /metrics/history, which
// only has GET, so every attempt failed with "Failed to add value".)

export function metricValueRequest(
  companyId: string,
  metricId: string,
  input: { date: string; value: number }
): { url: string; init: RequestInit } {
  return {
    url: `/api/companies/${companyId}/metrics/definitions/${metricId}/values`,
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value: input.value, date: input.date }),
    },
  };
}
