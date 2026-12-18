import { describe, it, expect } from "vitest";
import { decideRoute, sessionInfoFromAuth, type SessionInfo } from "@/lib/route-access";

describe("sessionInfoFromAuth", () => {
  it("treats no auth, or an auth object without a user, as logged out", () => {
    for (const auth of [null, undefined, {}, { user: null }, { user: undefined }]) {
      expect(sessionInfoFromAuth(auth)).toEqual({ isLoggedIn: false, roles: [] });
    }
    expect(decideRoute("/dashboard", "", sessionInfoFromAuth({}))).toMatchObject({ type: "redirect", to: "/login" });
    expect(decideRoute("/admin", "", sessionInfoFromAuth({ user: null }))).toMatchObject({ type: "redirect", to: "/login" });
  });

  it("keeps roles and status for a real session", () => {
    expect(sessionInfoFromAuth({ user: { roles: ["ADMIN"], status: "APPROVED" } })).toEqual({
      isLoggedIn: true,
      roles: ["ADMIN"],
      status: "APPROVED",
    });
    expect(sessionInfoFromAuth({ user: {} })).toEqual({ isLoggedIn: true, roles: [], status: undefined });
  });
});

const loggedOut: SessionInfo = { isLoggedIn: false, roles: [] };
const pendingFounder: SessionInfo = { isLoggedIn: true, roles: ["FOUNDER"], status: "PENDING" };
const approvedFounder: SessionInfo = { isLoggedIn: true, roles: ["FOUNDER"], status: "APPROVED" };
const admin: SessionInfo = { isLoggedIn: true, roles: ["ADMIN"], status: "APPROVED" };
const adminAndFounder: SessionInfo = { isLoggedIn: true, roles: ["ADMIN", "FOUNDER"], status: "APPROVED" };

describe("decideRoute — public routes", () => {
  it("allows the homepage logged out", () => {
    expect(decideRoute("/", "", loggedOut)).toEqual({ type: "next" });
  });

  it.each([
    "/login",
    "/signup",
    "/set-password",
    "/api/auth/session",
    "/api/auth/set-password/resend",
    "/share/abc123",
    "/api/cron/reminders",
    "/investors",
    "/brand/dfs-logo-primary.png",
    "/api/share/abc123",
    "/api/share/abc123/view",
    "/api/share/abc123/attachment/ckdoc123", // B-249: the route checks the token itself
    "/lp",
    "/lp/reports/abc123",
    "/api/lp/auth/request",
    "/api/lp/auth/verify",
    "/api/lp/auth/logout",
  ])("allows %s logged out", (path) => {
    expect(decideRoute(path, "", loggedOut)).toEqual({ type: "next" });
  });

  // Part 7 (WS18) — the fifth member of the "sessionless client hits the
  // auth middleware" family (/api/cron, /brand, /api/share, inline images).
  // LPs never have a NextAuth session; the lp_session cookie checked in
  // lib/lp-auth.ts is their real gate, not this middleware.
  it("allows /lp and /api/lp with no session (LPs authenticate via lp_session, not NextAuth)", () => {
    expect(decideRoute("/lp", "", loggedOut)).toEqual({ type: "next" });
    expect(decideRoute("/api/lp/auth/request", "", loggedOut)).toEqual({ type: "next" });
  });

  // Found 2026-07-06 (F15), during WS12 live verification: the page at
  // "/share/[token]" was already public, but the client-side data fetch it
  // makes to "/api/share/[token]" was not — so every investor (who has no
  // account) had that fetch 307-redirected to /login, and the share page
  // never actually rendered any data. The token itself is the
  // authorization for this endpoint, same as for "/share" itself.
  it("allows /api/share/[token] with no session (a share link's token is its own authorization)", () => {
    expect(decideRoute("/api/share/abc123", "", loggedOut)).toEqual({ type: "next" });
  });

  // Found 2026-07-06: email clients fetch the header logo from /brand
  // with no session; the middleware 307'd the image request to /login,
  // so every transactional email rendered with a broken logo.
  it("allows /brand assets with no session (email clients fetch the logo unauthenticated)", () => {
    expect(decideRoute("/brand/dfs-logo-primary.png", "", loggedOut)).toEqual({ type: "next" });
  });

  // Brand kit v3: icons, email header and OG card are fetched by browsers,
  // email clients and link-preview crawlers with no session.
  it("allows every installed brand image with no session", () => {
    for (const p of [
      "/brand/molly-icon.svg",
      "/brand/molly-apple-touch-180.png",
      "/brand/molly-icon-512.png",
      "/brand/molly-email-header.png",
      "/brand/molly-email-wordmark.png",
      "/brand/molly-og-card.png",
    ]) {
      expect(decideRoute(p, "", loggedOut)).toEqual({ type: "next" });
    }
  });

  // Company update theming: logo derivatives are fetched by sessionless
  // investors and email clients. The path has two dynamic segments, so it is a
  // trailing-slash prefix; lookalikes must stay protected.
  it("allows /api/logo/[companyId]/[file] with no session", () => {
    expect(decideRoute("/api/logo/ckabc1234567890abcdef/0123456789abcdef-email.png", "", loggedOut)).toEqual({ type: "next" });
  });

  it("does not make lookalikes of /api/logo public", () => {
    for (const p of ["/api/logos", "/api/logo", "/api/logo-admin/x", "/api/companies/c1/logo"]) {
      expect(decideRoute(p, "", loggedOut)).toEqual({ type: "redirect", to: "/login", callbackUrl: p });
    }
  });

  // Found 2026-07-03: Vercel Cron invocations carry no session, so without
  // this the middleware redirected every cron call to /login before the
  // route's own CRON_SECRET check ever ran — the daily reminder job had
  // silently never sent an email.
  it("allows /api/cron/reminders with no session (auth is enforced by CRON_SECRET in the route)", () => {
    expect(decideRoute("/api/cron/reminders", "", loggedOut)).toEqual({ type: "next" });
  });

  // Part 10, WS27.4 — the weekly Sheets-sync cron is the fourth cron route,
  // and the third-through-fourth instance of the "no-session client hits
  // auth middleware" bug family this codebase has already hit three times
  // (/api/cron/reminders, /brand, /api/share). It needs no PUBLIC_PREFIXES
  // change (the "/api/cron" prefix already covers it), but this regression
  // test pins that so a future prefix refactor can't silently regress it.
  it("allows /api/cron/sheets-sync with no session (auth is enforced by CRON_SECRET in the route)", () => {
    expect(decideRoute("/api/cron/sheets-sync", "", loggedOut)).toEqual({ type: "next" });
  });

  // Regression: the February bug matched "/" as a prefix, which made
  // isPublic true for every pathname (since every pathname starts with "/").
  // These two cases would have silently passed under that bug.
  it("REGRESSION: /dashboard is not public — requires login", () => {
    const result = decideRoute("/dashboard", "", loggedOut);
    expect(result.type).toBe("redirect");
  });

  it("REGRESSION: /admin is not public — requires login", () => {
    const result = decideRoute("/admin", "", loggedOut);
    expect(result.type).toBe("redirect");
  });

  it("REGRESSION: /api/dev/* is not public (dev bootstrap route was removed)", () => {
    const result = decideRoute("/api/dev/bootstrap", "", loggedOut);
    expect(result.type).toBe("redirect");
  });

  it("REGRESSION: an arbitrary API route is not public — requires login", () => {
    const result = decideRoute("/api/admin/dashboard", "", loggedOut);
    expect(result.type).toBe("redirect");
  });
});

describe("decideRoute — unauthenticated access", () => {
  it("redirects to /login with an encoded callbackUrl preserving path and query", () => {
    const result = decideRoute("/dashboard", "?foo=bar", loggedOut);
    expect(result).toEqual({ type: "redirect", to: "/login", callbackUrl: "/dashboard?foo=bar" });
  });
});

describe("decideRoute — pending founder", () => {
  it("redirects away from /dashboard", () => {
    const result = decideRoute("/dashboard", "", pendingFounder);
    expect(result).toEqual({ type: "redirect", to: "/login" });
  });

  it("allows /setup-wizard", () => {
    expect(decideRoute("/setup-wizard", "", pendingFounder)).toEqual({ type: "next" });
  });
});

describe("decideRoute — approved founder", () => {
  it("allows /dashboard", () => {
    expect(decideRoute("/dashboard", "", approvedFounder)).toEqual({ type: "next" });
  });

  it("redirects away from /admin", () => {
    expect(decideRoute("/admin", "", approvedFounder)).toEqual({ type: "redirect", to: "/dashboard" });
  });

  it("redirects away from a nested /admin route", () => {
    expect(decideRoute("/admin/settings", "", approvedFounder)).toEqual({ type: "redirect", to: "/dashboard" });
  });
});

describe("decideRoute — pure admin (no founder role)", () => {
  it("allows /admin", () => {
    expect(decideRoute("/admin", "", admin)).toEqual({ type: "next" });
  });

  it("redirects away from /dashboard", () => {
    expect(decideRoute("/dashboard", "", admin)).toEqual({ type: "redirect", to: "/admin" });
  });
});

describe("decideRoute — admin and founder", () => {
  it("allows /dashboard", () => {
    expect(decideRoute("/dashboard", "", adminAndFounder)).toEqual({ type: "next" });
  });

  it("allows /admin", () => {
    expect(decideRoute("/admin", "", adminAndFounder)).toEqual({ type: "next" });
  });
});

describe("decideRoute — Granola webhook (Part 37, WS110)", () => {
  const anon = { isLoggedIn: false, roles: [] as string[] };
  it("exempts exactly /api/webhooks/granola for an anonymous caller", () => {
    expect(decideRoute("/api/webhooks/granola", "", anon)).toEqual({ type: "next" });
  });
  it("does not exempt lookalikes or siblings", () => {
    for (const p of ["/api/webhooks", "/api/webhooks/other", "/api/webhooks/granola-x", "/api/webhooks/granola/x"]) {
      expect(decideRoute(p, "", anon)).toMatchObject({ type: "redirect", to: "/login" });
    }
  });
  it("still gates /admin/board", () => {
    expect(decideRoute("/admin/board", "", anon)).toMatchObject({ type: "redirect", to: "/login" });
  });
});

describe("decideRoute — Marge MCP endpoint (Part 39, WS123)", () => {
  const anon = { isLoggedIn: false, roles: [] as string[] };
  it("exempts exactly /api/mcp/marge for an anonymous caller", () => {
    expect(decideRoute("/api/mcp/marge", "", anon)).toEqual({ type: "next" });
  });
  it("does not exempt /api/mcp, sub-paths or lookalikes", () => {
    for (const p of ["/api/mcp", "/api/mcp/marge/x", "/api/mcp/marge-x", "/api/mcp/other", "/api/mcp/marge/"]) {
      expect(decideRoute(p, "", anon)).toMatchObject({ type: "redirect", to: "/login" });
    }
  });
});

describe("decideRoute — memo share pages (Part 40, WS128)", () => {
  const anon = { isLoggedIn: false, roles: [] as string[] };
  it("serves /share/m/<token> and its view API to an anonymous reader (public by the /share and /api/share prefixes)", () => {
    for (const p of ["/share/m/x", "/share/m/abcdefghijklmnopqrstuvwxyz0123456789_-ABCDEF", "/api/share/m/x/view"]) {
      expect(decideRoute(p, "", anon), p).toEqual({ type: "next" });
    }
  });
  it("does not make the memo admin pages or admin API public", () => {
    for (const p of ["/admin/memos", "/admin/memos/m1", "/admin/memos/template", "/api/admin/memos", "/api/admin/memos/m1/links"]) {
      expect(decideRoute(p, "", anon), p).toMatchObject({ type: "redirect", to: "/login" });
    }
  });
});
