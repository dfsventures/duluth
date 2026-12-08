import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// tailwind-merge only knows Tailwind's default scale, so it mistook our named
// type roles (text-label, text-cta, ...) for text colours and dropped them
// whenever a colour class followed — e.g. the primary Button lost its size and
// rendered at 16px. Register them (keep in sync with tailwind.config.ts).
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: ["display", "title", "heading", "body", "body-sm", "label", "cta", "caption", "row", "meta", "pane-title", "page-title", "doc-title", "section"] }],
      tracking: [{ tracking: ["label", "cta"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(date: Date | string): string {
  return new Date(date).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/**
 * B-370: a metric figure's date (MetricValue.date, "the date this metric is for"). Figures dated from a
 * period or a month are stored at 00:00 UTC on that day, so reading them in the viewer's time zone showed
 * the day before anywhere west of UTC (Sep 30 → "Sep 29"). Always read in UTC.
 */
export function formatFigureDate(date: Date | string): string {
  return new Date(date).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function formatPeriod(period: string): string {
  // "2025-Q1" -> "Q1 2025", "2025-01" -> "Jan 2025"
  const qMatch = period.match(/^(\d{4})-Q(\d)$/);
  if (qMatch) return `Q${qMatch[2]} ${qMatch[1]}`;

  const mMatch = period.match(/^(\d{4})-(\d{2})$/);
  if (mMatch) {
    const monthNames = [
      "Jan", "Feb", "Mar", "Apr", "May", "Jun",
      "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ];
    return `${monthNames[parseInt(mMatch[2]) - 1]} ${mMatch[1]}`;
  }

  // Part 45: "2025-H1" -> "H1 2025", bare "2025" -> "2025"
  const hMatch = period.match(/^(\d{4})-H([12])$/);
  if (hMatch) return `H${hMatch[2]} ${hMatch[1]}`;

  if (/^\d{4}$/.test(period)) return period;

  return period;
}

export function daysSince(date: Date | string): number {
  const d = new Date(date);
  const now = new Date();
  return Math.floor((now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));
}

/** Prepend https:// if no protocol is present. Returns empty string for blank input. */
export function normalizeUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) return trimmed;
  return `https://${trimmed}`;
}

export function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
