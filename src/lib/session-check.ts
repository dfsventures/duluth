// Keeps a signed-in session in step with the account: the account's roles and status are read
// again from the database at most once per SESSION_RECHECK_MS. When the account is gone or no
// longer approved, the session ends (the jwt callback returns null, which clears the cookie).
// No imports (no next-auth, no Prisma): the middleware config (auth.config.ts) reads the max age
// from here, and the re-check itself runs only in src/lib/auth.ts, which passes in the db lookup.

/** How often a session re-reads the account's roles and status. */
export const SESSION_RECHECK_MS = 5 * 60 * 1000;

/** How long a session lasts. Shared by the middleware and full auth configs. */
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

export interface SessionAccount {
  roles: string[];
  status: string;
}

type Token = Record<string, unknown>;

/**
 * Returns the token to keep (updated when re-read), or null to end the session. A database error
 * keeps the token unchanged (and unchecked) so a brief outage does not sign everyone out.
 */
export async function recheckSessionToken<T extends Token>(
  token: T,
  now: number,
  loadAccount: (id: string) => Promise<SessionAccount | null>,
  onError: (err: unknown) => void = () => {}
): Promise<T | null> {
  const checkedAt = typeof token.checkedAt === "number" ? token.checkedAt : 0;
  if (now - checkedAt < SESSION_RECHECK_MS && token.roles && token.status) return token;

  const id = typeof token.id === "string" ? token.id : "";
  if (!id) return null;

  let account: SessionAccount | null;
  try {
    account = await loadAccount(id);
  } catch (err) {
    onError(err);
    return token;
  }
  if (!account || account.status !== "APPROVED") return null;
  return { ...token, roles: account.roles, status: account.status, checkedAt: now };
}
