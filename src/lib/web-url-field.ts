// Save-time check for optional website / profile link fields (companies, providers).
import { validateWebUrl } from "@/lib/memos";

export type WebUrlField =
  | { ok: true; value: string | null | undefined }
  | { ok: false; error: string };

/**
 * undefined → not sent (leave as is); null or blank → cleared (null); anything else must be an
 * http(s) address (validateWebUrl), returned trimmed.
 */
export function checkWebUrlField(raw: unknown): WebUrlField {
  if (raw === undefined) return { ok: true, value: undefined };
  if (raw === null) return { ok: true, value: null };
  if (typeof raw === "string" && raw.trim() === "") return { ok: true, value: null };
  const v = validateWebUrl(raw);
  return v.ok ? { ok: true, value: v.value } : { ok: false, error: v.error };
}
