import { describe, it, expect, vi, beforeEach } from "vitest";

// Sessions re-read the account's roles and status every few minutes, and end when the account
// is gone or no longer approved. Mocked next-auth and db, synthetic data only.

const captured = vi.hoisted(() => ({ config: null as any }));
vi.mock("next-auth", () => ({
  default: (config: unknown) => {
    captured.config = config;
    return { handlers: {}, auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() };
  },
}));
vi.mock("next-auth/providers/credentials", () => ({ default: (c: unknown) => ({ id: "credentials", ...(c as object) }) }));
vi.mock("next-auth/providers/google", () => ({ default: (c: unknown) => ({ id: "google", ...(c as object) }) }));
vi.mock("@/lib/credentials-authorize", () => ({ authorizeCredentials: vi.fn() }));
vi.mock("@/lib/signin-audit", () => ({ currentRequestInfo: vi.fn(), logSignInFailed: vi.fn(), logSignInSucceeded: vi.fn() }));
vi.mock("@/lib/google-signin", () => ({ resolveGoogleSignIn: vi.fn() }));

const mockUserFind = vi.fn();
vi.mock("@/lib/db", () => ({ db: { user: { findUnique: (...a: unknown[]) => mockUserFind(...a) } } }));

import { recheckSessionToken, SESSION_RECHECK_MS, SESSION_MAX_AGE_SECONDS } from "@/lib/session-check";
import { authConfig } from "@/lib/auth.config";
import "@/lib/auth";

const NOW = 1_800_000_000_000;
const fresh = { id: "u1", roles: ["FOUNDER"], status: "APPROVED", checkedAt: NOW - 60_000 };
const stale = { ...fresh, checkedAt: NOW - SESSION_RECHECK_MS - 1 };

describe("recheckSessionToken", () => {
  it("does not re-read a token checked within the window", async () => {
    const load = vi.fn();
    expect(await recheckSessionToken(fresh, NOW, load)).toBe(fresh);
    expect(load).not.toHaveBeenCalled();
  });

  it("re-reads a stale token and stamps the time", async () => {
    const load = vi.fn().mockResolvedValue({ roles: ["FOUNDER"], status: "APPROVED" });
    expect(await recheckSessionToken(stale, NOW, load)).toEqual({ ...stale, checkedAt: NOW });
    expect(load).toHaveBeenCalledWith("u1");
  });

  it("re-reads a token issued before the time stamp existed", async () => {
    const load = vi.fn().mockResolvedValue({ roles: ["ADMIN"], status: "APPROVED" });
    const old = { id: "u1", roles: ["ADMIN"], status: "APPROVED" };
    expect(await recheckSessionToken(old, NOW, load)).toEqual({ ...old, checkedAt: NOW });
  });

  it("picks up a role change", async () => {
    const load = vi.fn().mockResolvedValue({ roles: ["FOUNDER", "ADMIN"], status: "APPROVED" });
    expect((await recheckSessionToken(stale, NOW, load))!.roles).toEqual(["FOUNDER", "ADMIN"]);
  });

  it("ends the session when the account no longer exists", async () => {
    expect(await recheckSessionToken(stale, NOW, vi.fn().mockResolvedValue(null))).toBeNull();
  });

  it("ends the session when the account is pending or rejected", async () => {
    for (const status of ["PENDING", "REJECTED"]) {
      expect(await recheckSessionToken(stale, NOW, vi.fn().mockResolvedValue({ roles: ["FOUNDER"], status })), status).toBeNull();
    }
  });

  it("ends a session whose token carries no account id", async () => {
    const load = vi.fn();
    expect(await recheckSessionToken({ roles: ["FOUNDER"], status: "APPROVED" }, NOW, load)).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it("keeps the token unchanged when the database read fails", async () => {
    const onError = vi.fn();
    const out = await recheckSessionToken(stale, NOW, vi.fn().mockRejectedValue(new Error("down")), onError);
    expect(out).toBe(stale);
    expect(onError).toHaveBeenCalled();
  });
});

describe("auth config", () => {
  it("sessions last 7 days, in both the middleware and full configs", () => {
    expect(SESSION_MAX_AGE_SECONDS).toBe(7 * 24 * 60 * 60);
    expect(authConfig.session).toEqual({ strategy: "jwt", maxAge: SESSION_MAX_AGE_SECONDS });
    expect(captured.config.session).toEqual({ strategy: "jwt", maxAge: SESSION_MAX_AGE_SECONDS });
  });

  it("the middleware config never reads the database", async () => {
    const token = { id: "u1", roles: ["FOUNDER"], status: "APPROVED" };
    expect(await authConfig.callbacks!.jwt!({ token } as any)).toBe(token);
  });
});

describe("full jwt callback", () => {
  beforeEach(() => mockUserFind.mockReset());
  const jwt = (args: object) => captured.config.callbacks.jwt(args);

  it("at sign-in, copies roles and status and stamps the check time", async () => {
    mockUserFind.mockResolvedValue({ id: "u1", roles: ["FOUNDER"], status: "APPROVED" });
    const out = await jwt({ token: {}, user: { email: "f@example.com" }, account: { provider: "credentials" } });
    expect(out).toMatchObject({ id: "u1", roles: ["FOUNDER"], status: "APPROVED" });
    expect(typeof out.checkedAt).toBe("number");
  });

  it("on a later request with a fresh token, does not touch the database", async () => {
    const out = await jwt({ token: { ...fresh, checkedAt: Date.now() } });
    expect(out.id).toBe("u1");
    expect(mockUserFind).not.toHaveBeenCalled();
  });

  it("on a later request with a stale token, ends the session for a removed account", async () => {
    mockUserFind.mockResolvedValue(null);
    expect(await jwt({ token: { ...fresh, checkedAt: 0 } })).toBeNull();
    expect(mockUserFind).toHaveBeenCalledWith({ where: { id: "u1" }, select: { roles: true, status: true } });
  });

  it("on a later request with a stale token, ends the session for a rejected account", async () => {
    mockUserFind.mockResolvedValue({ roles: ["FOUNDER"], status: "REJECTED" });
    expect(await jwt({ token: { ...fresh, checkedAt: 0 } })).toBeNull();
  });
});
