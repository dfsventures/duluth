// Part 39 (WS121). Shared shapes for the Marge tool functions. No database access here.
import { SITE_URL } from "@/lib/org";

export interface ToolOutput {
  /** What the model reads. Plain text; founder-written or meeting-derived text sits in labelled blocks. */
  text: string;
  /** The same data, structured, for Marge's code. Never contains an email address. */
  structured: Record<string, unknown>;
  /** Rows returned (audit metadata carries this count, never content). */
  count: number;
}

/** A user-facing refusal: one plain sentence, returned to Marge as an MCP tool error. */
export class ToolError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
    this.name = "ToolError";
  }
}

/** The one place Molly's public origin is read for links in tool results. */
export function mollyOrigin(): string {
  return (process.env.NEXTAUTH_URL || SITE_URL).replace(/\/+$/, "");
}
export const companyUrl = (id: string) => `${mollyOrigin()}/admin/companies/${id}`;
/** An update's own page (/updates/<id>); admins can open it for any company's update. */
export const updateUrl = (id: string) => `${mollyOrigin()}/updates/${id}`;
export const boardUrl =() => `${mollyOrigin()}/admin/board`;
export const broadcastUrl = (id: string) => `${mollyOrigin()}/admin/broadcasts/${id}`;
export const memoUrl = (id: string) => `${mollyOrigin()}/admin/memos/${id}`;

export const isoDate = (d: Date | null | undefined): string | null => (d ? d.toISOString().slice(0, 10) : null);

/** $1,250,000 (whole dollars). The raw number goes in `structured`. */
export function money(n: number): string {
  return `$${Math.round(n).toLocaleString("en-US")}`;
}

/** What a dry run returns in `structuredContent.preview`; rendered by Marge's code, never by the model. */
export interface MargePreview {
  action:
    | "Create card"
    | "Edit card"
    | "Move card"
    | "Add link"
    | "Create draft broadcast"
    | "Edit draft broadcast"
    | "Create memo"
    | "Edit memo section"
    | "Link memo to company"
    | "Edit memo details"
    | "Add update"
    | "Record metric"
    | "Create company"
    | "Create company and add update"
    | "Add to pipeline"
    | "Take back drop";
  target?: string;
  fields: { label: string; before?: string; after: string }[];
  warnings: string[];
  expectedUpdatedAt?: string;
  /** Memo edits (Part 40): the section or memo version the preview was built from. */
  expectedVersion?: number;
}
