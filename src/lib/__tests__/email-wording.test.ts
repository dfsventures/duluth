import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// B-444 (docs/design/email-wording-v1.md, approved 2026-12-11): sentence case,
// the internal footer on team notices, two preheader overrides, and the
// broadcast footer's opt-out sentence plus an optional postal address line.
// Mocks only the Resend SDK.

const mockSend = vi.fn();
const mockBatchSend = vi.fn();
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: (...args: unknown[]) => mockSend(...args) };
    batch = { send: (...args: unknown[]) => mockBatchSend(...args) };
  },
}));

import * as email from "@/lib/email";
import { EMAIL_SAMPLES } from "./fixtures/email-samples";

const ROOT = join(__dirname, "..", "..", "..");
const SOURCE = readFileSync(join(ROOT, "src/lib/email.ts"), "utf8");
const COMMENTS_ROUTE = readFileSync(join(ROOT, "src/app/api/updates/[id]/comments/route.ts"), "utf8");

const OPT_OUT = "Not useful to you? Reply and we'll take you off broadcasts.";
const INTERNAL = "Team notice from Molly.";
const PERSON = "Questions? Reply to this email. It reaches a person.";

async function render(name: string): Promise<{ html: string; subject: string }> {
  const s = EMAIL_SAMPLES.find((x) => x.name === name)!;
  mockSend.mockReset();
  mockBatchSend.mockReset();
  mockSend.mockResolvedValue({ data: { id: "e1" }, error: null });
  mockBatchSend.mockResolvedValue({ data: { data: [{ id: "e1" }], errors: [] }, error: null });
  await s.send(email);
  return s.batch
    ? (mockBatchSend.mock.calls[0][0] as { html: string; subject: string }[])[0]
    : (mockSend.mock.calls[0][0] as { html: string; subject: string });
}

function preheader(html: string): string {
  return /<div style="display:none;[^"]*">([\s\S]*?)&#847;/.exec(html)?.[1] ?? "";
}

beforeEach(() => {
  process.env.BROADCAST_COPY_EMAIL = "copy@example.com";
  delete process.env.BROADCAST_POSTAL_ADDRESS;
});
afterEach(() => {
  delete process.env.BROADCAST_COPY_EMAIL;
  delete process.env.BROADCAST_POSTAL_ADDRESS;
});

describe("B-444 wording in the source", () => {
  it("email.ts never says the old brand name", () => {
    expect(SOURCE).not.toMatch(/DFS Lab/);
  });

  it("no Title Case button labels or eyebrows are left", () => {
    const old = [
      "Set Your Password",
      "Set Up Your Account",
      "Set Up Access",
      "Submit an Update",
      "Sign In →",
      "Get Started →",
      "Review Your Submission",
      "Review Diligence",
      "Review Application",
      "Review Draft",
      "Read the Report",
      "View in Dashboard",
      "View Comment",
      "Access Approved",
      "Access Request",
      "Portfolio Update",
      "New Application",
      "Team Invite",
      "Due Diligence",
      "Weekly Digest",
      "New Comment",
      "LP Portal Access",
      "Fund Report",
      "System Check",
      "This Week's Todos",
    ];
    for (const s of old) {
      expect(SOURCE, s).not.toContain(s);
      expect(COMMENTS_ROUTE, s).not.toContain(s);
    }
    expect(COMMENTS_ROUTE).toContain('ctaLabel: "View comment →"');
    expect(COMMENTS_ROUTE).toContain('ctaLabel: "Open company page →"');
  });

  it("no rendered email has a Title Case button label", async () => {
    for (const s of EMAIL_SAMPLES) {
      const { html } = await render(s.name);
      for (const m of html.matchAll(/class="btn-a"[^>]*>([^<]*)<\/a>/g)) {
        const words = m[1].replace("→", "").trim().split(/\s+/).slice(1);
        const capitalised = words.filter((w) => /^[A-Z][a-z]/.test(w) && w !== "Molly");
        expect(capitalised, `${s.name}: ${m[1]}`).toEqual([]);
      }
    }
  });
});

describe("B-444 diligence complete (founder)", () => {
  it("drops the exclamation marks and uses the contraction", async () => {
    const { html, subject } = await render("diligence-complete-founder");
    expect(subject).toBe("Acme Ltd — all done");
    expect(html).toContain(">All done</h1>");
    expect(html).not.toContain("All done!");
    expect(html).toContain("We're reviewing your documents");
  });
});

describe("B-444 footers", () => {
  it("team notices get the internal footer", async () => {
    for (const name of ["new-signup", "update-published", "diligence-complete-admin", "digest-draft-ready", "broadcast-team-copy"]) {
      const { html } = await render(name);
      expect(html, name).toContain(INTERNAL);
      expect(html, name).not.toContain(PERSON);
    }
  });

  it("founder-facing emails keep the person footer", async () => {
    for (const name of ["approval", "update-reminder", "comment", "lp-report", "broadcast"]) {
      const { html } = await render(name);
      expect(html, name).toContain(PERSON);
      expect(html, name).not.toContain(INTERNAL);
    }
  });

  it("the reminder no longer repeats 'Reply to this email' or the filler line", async () => {
    const { html } = await render("update-reminder");
    expect(html).not.toContain("Reply to this email if you have any questions");
    expect(html).not.toContain("genuinely helps");
    expect(html.split("Reply to this email").length - 1).toBe(1);
  });
});

describe("B-444 preheaders", () => {
  it("the comment email previews the comment itself", async () => {
    const { html } = await render("comment");
    expect(preheader(html)).toMatch(/^Thanks for the detail on onboarding\. Could you say more about what changed/);
    expect(preheader(html).length).toBeLessThanOrEqual(101);
  });

  it("the access code email previews the expiry, never the code", async () => {
    const { html } = await render("lp-otp");
    expect(preheader(html)).toBe("Your code is inside. It expires in 10 minutes.");
    expect(preheader(html)).not.toContain("482916");
    expect(html).toContain("If you didn't request this");
  });
});

describe("B-444 broadcast footer", () => {
  it("shows the opt-out sentence and no address line when BROADCAST_POSTAL_ADDRESS is unset", async () => {
    const { html } = await render("broadcast");
    expect(html).toContain(OPT_OUT);
    expect(html).toMatch(/Molly, our portfolio platform<br>\nQuestions\? Reply to this email/);
  });

  it("shows the address, escaped, on its own line under the org line when set", async () => {
    process.env.BROADCAST_POSTAL_ADDRESS = "  1 Example Street, Suite <2> & Co, Sampletown  ";
    for (const name of ["broadcast", "broadcast-batch"]) {
      const { html } = await render(name);
      expect(html, name).toContain(
        "Molly, our portfolio platform<br>\n1 Example Street, Suite &lt;2&gt; &amp; Co, Sampletown<br>\nQuestions? Reply to this email"
      );
      expect(html, name).toContain(OPT_OUT);
    }
  });

  it("a blank address renders no line", async () => {
    process.env.BROADCAST_POSTAL_ADDRESS = "   ";
    const { html } = await render("broadcast");
    expect(html).toMatch(/Molly, our portfolio platform<br>\nQuestions\? Reply/);
  });

  it("other emails never show the address", async () => {
    process.env.BROADCAST_POSTAL_ADDRESS = "1 Example Street";
    for (const name of ["approval", "lp-report", "broadcast-team-copy"]) {
      const { html } = await render(name);
      expect(html, name).not.toContain("1 Example Street");
    }
  });
});
