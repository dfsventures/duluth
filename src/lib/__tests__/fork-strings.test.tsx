import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// Part 48 (WS190): with no new env set, DFS's strings and hosts are unchanged; a fork renames
// itself with NEXT_PUBLIC_ORG_NAME, NEXT_PUBLIC_SITE_URL and NEXTAUTH_URL only.

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard", useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: { user: { name: "Sample Person", roles: ["FOUNDER"] } }, status: "authenticated" }),
  signOut: vi.fn(),
}));
vi.mock("swr", () => ({ default: () => ({ data: undefined, mutate: vi.fn() }) }));
vi.mock("@/context/company-context", () => ({ useCompany: () => ({ selectedCompany: null, companies: [] }) }));
vi.mock("@anthropic-ai/sdk", () => ({ default: class {} }));
vi.mock("@/lib/db", () => ({ db: {} }));

const KEYS = ["NEXT_PUBLIC_ORG_NAME", "NEXT_PUBLIC_SITE_URL", "NEXTAUTH_URL"] as const;
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));

beforeEach(() => {
  for (const k of KEYS) delete process.env[k];
  vi.resetModules();
});
afterAll(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

function setFork() {
  process.env.NEXT_PUBLIC_ORG_NAME = "Acme Ventures";
  process.env.NEXT_PUBLIC_SITE_URL = "https://portfolio.example.com/";
  process.env.NEXTAUTH_URL = "https://portfolio.example.com";
}

const promptInput = {
  notesText: "notes",
  ctx: { people: [], projects: [], openCards: [] },
  weekOf: "2026-12-07",
  pastRiddles: [],
};

describe("site URL", () => {
  it("defaults to DFS's canonical host", async () => {
    const { SITE_URL, SITE_HOST } = await import("@/lib/org");
    expect(SITE_URL).toBe("https://molly.dfs.vc");
    expect(SITE_HOST).toBe("molly.dfs.vc");
    const { mollyOrigin } = await import("@/lib/marge-tools/types");
    expect(mollyOrigin()).toBe("https://molly.dfs.vc");
  });

  it("follows NEXT_PUBLIC_SITE_URL, trailing slash dropped", async () => {
    setFork();
    const { SITE_URL, SITE_HOST } = await import("@/lib/org");
    expect(SITE_URL).toBe("https://portfolio.example.com");
    expect(SITE_HOST).toBe("portfolio.example.com");
  });
});

describe("memo share pages: internal hosts", () => {
  const BASE = [
    "molly.dfs.vc",
    "molly.dfslab.net",
    "granola.ai",
    "notion.so",
    "notion.site",
    "docs.google.com",
    "drive.google.com",
    "slack.com",
  ];

  it("is exactly today's list with no env set", async () => {
    const { INTERNAL_HOSTS } = await import("@/lib/memo-render");
    expect(INTERNAL_HOSTS).toEqual(BASE);
  });

  it("does not grow when NEXTAUTH_URL is one of DFS's hosts", async () => {
    process.env.NEXTAUTH_URL = "https://molly.dfslab.net";
    const { INTERNAL_HOSTS } = await import("@/lib/memo-render");
    expect(INTERNAL_HOSTS).toEqual(BASE);
  });

  it("adds a fork's own host, and still strips DFS's two hosts", async () => {
    setFork();
    const { INTERNAL_HOSTS, renderMemoMarkdown } = await import("@/lib/memo-render");
    expect(INTERNAL_HOSTS).toContain("portfolio.example.com");
    const md = "[a](https://portfolio.example.com/admin/memos/m1) [b](https://molly.dfs.vc/x) [c](https://molly.dfslab.net/y) [d](https://acme.example.org/)";
    const html = renderMemoMarkdown(md, { surface: "share" });
    expect(html).not.toContain("portfolio.example.com");
    expect(html).not.toContain("molly.dfs.vc");
    expect(html).not.toContain("molly.dfslab.net");
    expect(html).toContain('href="https://acme.example.org/"');
  });
});

describe("founder sidebar label", () => {
  it('says "From DFS" with no env set, URL unchanged', async () => {
    const { Sidebar } = await import("@/components/layout/sidebar");
    const html = renderToStaticMarkup(<Sidebar />);
    expect(html).toContain("From DFS");
    expect(html).toContain('href="/from-dfs"');
  });

  it("uses the fork's name, same URL", async () => {
    setFork();
    const { Sidebar } = await import("@/components/layout/sidebar");
    const html = renderToStaticMarkup(<Sidebar />);
    expect(html).toContain("From Acme Ventures");
    expect(html).not.toContain("From DFS");
    expect(html).toContain('href="/from-dfs"');
  });
});

describe("digest prompt", () => {
  it("names DFS with no env set (wording unchanged)", async () => {
    const { buildPrompt } = await import("@/lib/digest-extraction");
    const p = buildPrompt(promptInput);
    expect(p).toContain("DFS's own funds and the money going into them");
    expect(p).toContain("fund vehicles (including funds DFS runs with a partner)");
    expect(p).toContain("Is it about the mechanics of a DFS fund, its LPs or its expenses?");
    expect(p).toContain("Did it happen outside DFS, with no DFS action attached? Market news.");
  });

  it("names the fork and never DFS when NEXT_PUBLIC_ORG_NAME is set", async () => {
    setFork();
    const { buildPrompt } = await import("@/lib/digest-extraction");
    const p = buildPrompt(promptInput);
    expect(p).toContain("Acme Ventures's own funds");
    expect(p).not.toMatch(/\bDFS\b/);
  });
});
