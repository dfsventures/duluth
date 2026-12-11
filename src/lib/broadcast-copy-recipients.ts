// Part 50 (WS196). Who gets the broadcast team copy: ticked admins, extra addresses,
// and BROADCAST_COPY_EMAIL. Trimmed, lower-cased, de-duplicated, capped.
import { db } from "@/lib/db";

export const MAX_COPY_EXTRAS = 20; // JC-BCC-G
export const MAX_COPY_RECIPIENTS = 50; // JC-BCC-G

const ADDRESS = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;

/** Trimmed lower-case address, or null when it isn't one (JC-BCC-F). */
export function cleanCopyAddress(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const e = raw.trim().toLowerCase();
  return e.length <= 254 && ADDRESS.test(e) ? e : null;
}

/** BROADCAST_COPY_EMAIL split on commas/semicolons (JC-BCC-E); bad parts logged and skipped. */
export function envCopyAddresses(value = process.env.BROADCAST_COPY_EMAIL): string[] {
  if (!value?.trim()) return [];
  const out: string[] = [];
  let skipped = 0;
  for (const part of value.split(/[,;]/)) {
    if (!part.trim()) continue;
    const clean = cleanCopyAddress(part);
    if (clean) out.push(clean);
    else skipped++;
  }
  // Never log the address itself.
  if (skipped) console.error(`BROADCAST_COPY_EMAIL: skipped ${skipped} value(s) that are not an email address`);
  return out;
}

/**
 * Every list in order, each address cleaned (cleanCopyAddress), first occurrence wins,
 * anything that isn't an address skipped. No cap. Pure. Shared with the weekly digest
 * send (B-457, F230), so an address that is both a ticked admin and an extra gets one email.
 */
export function mergeAddresses(...lists: string[][]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of lists.flat()) {
    const e = cleanCopyAddress(raw);
    if (!e || seen.has(e)) continue;
    seen.add(e);
    out.push(e);
  }
  return out;
}

/** Admins, then extras, then env; first occurrence wins; at most MAX_COPY_RECIPIENTS. Pure. */
export function mergeCopyRecipients(admins: string[], extras: string[], env: string[]): string[] {
  const out = mergeAddresses(admins, extras, env);
  if (out.length > MAX_COPY_RECIPIENTS) {
    console.error(`Broadcast team copy: ${out.length} addresses, sending to the first ${MAX_COPY_RECIPIENTS} only`);
    return out.slice(0, MAX_COPY_RECIPIENTS);
  }
  return out;
}

/** The list for one publish. */
export async function broadcastCopyRecipients(): Promise<string[]> {
  const [admins, extras] = await Promise.all([
    db.user.findMany({
      where: { roles: { has: "ADMIN" }, status: "APPROVED", receivesBroadcastCopy: true }, // JC-BCC-C
      select: { email: true },
      orderBy: { name: "asc" },
    }),
    db.broadcastCopyRecipient.findMany({ select: { email: true }, orderBy: { createdAt: "asc" } }),
  ]);
  return mergeCopyRecipients(
    admins.map((a) => a.email),
    extras.map((e) => e.email),
    envCopyAddresses()
  );
}
