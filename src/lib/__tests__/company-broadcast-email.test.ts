import { describe, it, expect, vi, beforeEach } from "vitest";

// Part 30, WS72 — sendCompanyBroadcastEmail / sendCompanyBroadcastEmails.
// Mirrors lp-report-published-email.test.ts: mock only the resend SDK and
// exercise the real functions. The mock class needs a `batch` member
// alongside `emails` for the fan-out helper.

const mockSend = vi.fn();
const mockBatchSend = vi.fn();
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: (...args: unknown[]) => mockSend(...args) };
    batch = { send: (...args: unknown[]) => mockBatchSend(...args) };
  },
}));

import { sendCompanyBroadcastEmail, sendCompanyBroadcastEmails, sendBroadcastTeamCopy } from "@/lib/email";

beforeEach(() => {
  mockSend.mockReset();
  mockBatchSend.mockReset();
  mockSend.mockResolvedValue({ data: { id: "email-1" }, error: null });
  mockBatchSend.mockResolvedValue({ data: { data: [{ id: "email-1" }], errors: [] }, error: null });
});

describe("sendCompanyBroadcastEmail", () => {
  it("includes the body markup verbatim, unescaped", async () => {
    await sendCompanyBroadcastEmail({
      email: "founder@example.com",
      subject: "Hello portfolio",
      bodyHtml: "<p>Big news — <strong>we raised</strong> a fund.</p><ul><li>One</li></ul>",
    });
    const html = mockSend.mock.calls[0][0].html as string;
    expect(html).toContain("<strong>we raised</strong>");
    // B-429: list tags gain inline email styles; the content is not escaped.
    expect(html).toContain('<ul style="margin:0 0 16px;padding:0 0 0 20px;"><li style="margin:0 0 8px;">One</li></ul>');
  });

  it("escapes plain-text fields (recipientName) — the F47 contract", async () => {
    await sendCompanyBroadcastEmail({
      email: "founder@example.com",
      recipientName: '<Bad> & "Name"',
      subject: "Hello",
      bodyHtml: "<p>hi</p>",
    });
    const html = mockSend.mock.calls[0][0].html as string;
    expect(html).toContain("Hi &lt;Bad&gt;");
    expect(html).not.toContain("Hi <Bad>");
  });

  it("never puts a company name in the output — the template accepts no company field at all (JC-BC-G)", async () => {
    await sendCompanyBroadcastEmail({
      email: "founder@example.com",
      recipientName: "Jane",
      subject: "Update",
      bodyHtml: "<p>Some news for everyone.</p>",
    });
    const html = mockSend.mock.calls[0][0].html as string;
    expect(html).not.toContain("Acme");
    expect(html).not.toContain("Northwind");
  });

  it("sends from the module FROM constant with replyTo TEAM_EMAIL", async () => {
    await sendCompanyBroadcastEmail({ email: "founder@example.com", subject: "Hi", bodyHtml: "<p>hi</p>" });
    const call = mockSend.mock.calls[0][0];
    expect(call.from).toBeTruthy();
    expect(call.replyTo).toBeTruthy();
  });

  it("falls back to 'Hello,' when recipientName is missing", async () => {
    await sendCompanyBroadcastEmail({ email: "founder@example.com", subject: "Hi", bodyHtml: "<p>hi</p>" });
    const html = mockSend.mock.calls[0][0].html as string;
    expect(html).toContain("Hello,");
  });
});

describe("sendCompanyBroadcastEmails (fan-out)", () => {
  it("issues exactly two batch.send calls (100 + 50) for 150 messages", async () => {
    const messages = Array.from({ length: 150 }, (_, i) => ({
      email: `p${i}@example.com`,
      subject: "Update",
      bodyHtml: "<p>hi</p>",
    }));
    await sendCompanyBroadcastEmails(messages);
    expect(mockBatchSend).toHaveBeenCalledTimes(2);
    expect(mockBatchSend.mock.calls[0][0]).toHaveLength(100);
    expect(mockBatchSend.mock.calls[1][0]).toHaveLength(50);
  });

  it("marks exactly the permissive-errors index failed and the rest ok, in input order", async () => {
    mockBatchSend.mockResolvedValueOnce({
      data: { data: [{ id: "e1" }, { id: "e2" }, { id: "e3" }], errors: [{ index: 1, message: "invalid" }] },
      error: null,
    });
    const messages = [
      { email: "a@example.com", subject: "Hi", bodyHtml: "<p>hi</p>" },
      { email: "b@example.com", subject: "Hi", bodyHtml: "<p>hi</p>" },
      { email: "c@example.com", subject: "Hi", bodyHtml: "<p>hi</p>" },
    ];
    const result = await sendCompanyBroadcastEmails(messages);
    expect(result).toEqual([
      { email: "a@example.com", ok: true },
      { email: "b@example.com", ok: false, error: "invalid" },
      { email: "c@example.com", ok: true },
    ]);
  });

  it("marks every message in a thrown/errored chunk as failed and still returns results for other chunks", async () => {
    mockBatchSend
      .mockResolvedValueOnce({ data: null, error: "quota exceeded" })
      .mockResolvedValueOnce({ data: { data: [{ id: "e1" }], errors: [] }, error: null });

    const messages = Array.from({ length: 150 }, (_, i) => ({
      email: `p${i}@example.com`,
      subject: "Update",
      bodyHtml: "<p>hi</p>",
    }));
    const result = await sendCompanyBroadcastEmails(messages);
    expect(result).toHaveLength(150);
    expect(result.slice(0, 100).every((r) => r.ok === false)).toBe(true);
    expect(result.slice(100).every((r) => r.ok === true)).toBe(true);
  });

  it("marks a chunk failed when batch.send throws, without letting the throw escape", async () => {
    mockBatchSend.mockRejectedValueOnce(new Error("network error"));
    const messages = [{ email: "a@example.com", subject: "Hi", bodyHtml: "<p>hi</p>" }];
    const result = await sendCompanyBroadcastEmails(messages);
    expect(result).toEqual([{ email: "a@example.com", ok: false, error: expect.stringContaining("network error") }]);
  });
});

// Part 50 (WS196): the copy goes to a list, one private message per address.
describe("sendBroadcastTeamCopy", () => {
  const THREE = ["a@example.com", "b@example.com", "c@example.com"];
  type Msg = { to: unknown; subject: string; html: string; bcc?: unknown; cc?: unknown };

  it("sends nothing when the list is empty", async () => {
    const sent = await sendBroadcastTeamCopy({ to: [], subject: "Hi", bodyHtml: "<p>x</p>", recipientCount: 3 });
    expect(sent).toBe(0);
    expect(mockSend).not.toHaveBeenCalled();
    expect(mockBatchSend).not.toHaveBeenCalled();
  });

  it("sends one batch with one [Copy] message per address, labelled as a team copy with the recipient count", async () => {
    mockBatchSend.mockResolvedValueOnce({ data: { data: [{ id: "1" }, { id: "2" }, { id: "3" }], errors: [] }, error: null });
    const sent = await sendBroadcastTeamCopy({ to: THREE, subject: "Hi", bodyHtml: "<p><strong>news</strong></p>", recipientCount: 12 });
    expect(sent).toBe(3);
    expect(mockSend).not.toHaveBeenCalled();
    expect(mockBatchSend).toHaveBeenCalledTimes(1);
    const msgs = mockBatchSend.mock.calls[0][0] as Msg[];
    expect(mockBatchSend.mock.calls[0][1]).toEqual({ batchValidation: "permissive" });
    expect(msgs.map((m) => m.to)).toEqual(THREE);
    for (const m of msgs) {
      expect(typeof m.to).toBe("string");
      expect(m.bcc).toBeUndefined();
      expect(m.cc).toBeUndefined();
      expect(m.subject).toBe("[Copy] Hi");
      expect(m.html).toBe(msgs[0].html);
    }
    expect(msgs[0].html).toContain("Team copy");
    expect(msgs[0].html).toContain("12 recipients");
    expect(msgs[0].html).toContain("<strong>news</strong>");
    for (const a of THREE) expect(msgs[0].html).not.toContain(a);
  });

  it("uses singular wording for one recipient", async () => {
    await sendBroadcastTeamCopy({ to: ["a@example.com"], subject: "Hi", bodyHtml: "<p>x</p>", recipientCount: 1 });
    expect((mockBatchSend.mock.calls[0][0] as Msg[])[0].html).toContain("1 recipient.");
  });

  it("returns 0 and never throws on a batch error or a provider throw", async () => {
    mockBatchSend.mockResolvedValueOnce({ data: null, error: "quota exceeded" });
    await expect(sendBroadcastTeamCopy({ to: THREE, subject: "Hi", bodyHtml: "<p>x</p>", recipientCount: 2 })).resolves.toBe(0);
    mockBatchSend.mockRejectedValueOnce(new Error("down"));
    await expect(sendBroadcastTeamCopy({ to: THREE, subject: "Hi", bodyHtml: "<p>x</p>", recipientCount: 2 })).resolves.toBe(0);
  });

  it("counts only the accepted copies when one address fails in permissive mode", async () => {
    mockBatchSend.mockResolvedValueOnce({
      data: { data: [{ id: "1" }, { id: "3" }], errors: [{ index: 1, message: "invalid" }] },
      error: null,
    });
    await expect(sendBroadcastTeamCopy({ to: THREE, subject: "Hi", bodyHtml: "<p>x</p>", recipientCount: 2 })).resolves.toBe(2);
  });
});

// Per-sender From / Reply-To (2026-10-15). Synthetic people only.
import { broadcastFrom, broadcastReplyTo } from "@/lib/email";

describe("per-sender broadcasts", () => {
  it("sends as '<first name> at <org>' on the verified address", () => {
    expect(broadcastFrom({ name: "Sam Partner", email: "sam@example.test" })).toBe("Sam at DFS <hello@dfs.vc>");
  });

  it("strips characters that could break the From header", () => {
    expect(broadcastFrom({ name: 'Sa"m<x>,;\r\nBcc: Partner' })).toBe("Samx at DFS <hello@dfs.vc>");
  });

  it("falls back to the shared sender when there is no usable name", () => {
    expect(broadcastFrom(null)).toBe("DFS <hello@dfs.vc>");
    expect(broadcastFrom({ name: "  " })).toBe("DFS <hello@dfs.vc>");
    expect(broadcastFrom({ name: "<<>>" })).toBe("DFS <hello@dfs.vc>");
  });

  it("replies go to the sender with the team inbox kept on", () => {
    expect(broadcastReplyTo({ email: "Sam@Example.test" })).toEqual(["sam@example.test", "team@example.com"]);
    expect(broadcastReplyTo(null)).toBe("team@example.com");
    expect(broadcastReplyTo({ email: "bad address@x" })).toBe("team@example.com");
  });

  it("fan-out and test send use the sender for every message", async () => {
    await sendCompanyBroadcastEmails(
      [{ email: "a@example.com", subject: "S", bodyHtml: "<p>x</p>" }],
      { name: "Sam Partner", email: "sam@example.test" }
    );
    const msg = (mockBatchSend.mock.calls[0][0] as { from: string; replyTo: unknown }[])[0];
    expect(msg.from).toBe("Sam at DFS <hello@dfs.vc>");
    expect(msg.replyTo).toEqual(["sam@example.test", "team@example.com"]);

    await sendCompanyBroadcastEmail({ email: "me@example.com", subject: "S", bodyHtml: "<p>x</p>" }, { name: "Sam" });
    expect(mockSend.mock.calls[0][0].from).toBe("Sam at DFS <hello@dfs.vc>");
  });
});
