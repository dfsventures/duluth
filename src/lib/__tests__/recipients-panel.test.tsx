import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Part 50 (WS197.5): the shared Settings recipients panel, for the digest and for
// Broadcast copies. No DOM in this repo's tests, so React's useState/useEffect are
// stubbed: the panel's state is fed in (as if loaded) and the tree it returns is
// rendered to markup and searched for its handlers. Placeholder people only.

const h = vi.hoisted(() => ({ queue: [] as unknown[], runEffects: false, sets: [] as unknown[] }));
vi.mock("react", async (orig) => {
  const actual = await orig<typeof import("react")>();
  return {
    ...actual,
    default: actual,
    useEffect: (fn: () => void) => {
      if (h.runEffects) fn();
    },
    useState: (init: unknown) => [h.queue.length ? h.queue.shift() : init, (v: unknown) => h.sets.push(v)],
  };
});

import { RecipientsPanel, BroadcastCopyRecipientsPanel, DigestRecipientsPanel } from "@/app/admin/settings/recipients-panel";

const ADMINS = [
  { id: "u1", name: "Sam Example", email: "sam@example.com", status: "APPROVED", receivesDigest: true, receivesBroadcastCopy: true },
  { id: "u2", name: "Jo Example", email: "jo@example.com", status: "PENDING", receivesDigest: false, receivesBroadcastCopy: true },
];

/** Feed the panel's state in hook order: admins, extras, loading, then defaults. */
function feed(admins: unknown[], extras: unknown[] = []) {
  h.queue = [admins, extras, false];
}

/** Calls a wrapper component and then the panel it returns, with fed state. */
function tree(el: ReactElement): ReactElement {
  let node: ReactElement = el;
  // Unwrap function components until we reach host elements (wrapper → RecipientsPanel).
  while (typeof node.type === "function") node = (node.type as (p: unknown) => ReactElement)(node.props);
  return node;
}

function findAll(node: ReactNode, pred: (e: ReactElement) => boolean, out: ReactElement[] = []): ReactElement[] {
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    for (const n of node) findAll(n, pred, out);
    return out;
  }
  const e = node as ReactElement<{ children?: ReactNode }>;
  if (pred(e)) out.push(e);
  findAll(e.props?.children, pred, out);
  return out;
}

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  h.queue = [];
});

describe("BroadcastCopyRecipientsPanel", () => {
  it("shows the tick label, ticked admins, and the setting line only when set", () => {
    // approvedOnly filters when loading; here the loaded list is already filtered, as the effect would leave it.
    feed([ADMINS[0]]);
    const on = renderToStaticMarkup(tree(<BroadcastCopyRecipientsPanel envSet />));
    expect(on).toContain("Receives broadcast copy");
    expect(on).toContain("Sam Example");
    expect(on).toContain("Team admins");
    expect(on).toContain("Additional recipients");
    expect(on).toContain('Also sent to the address in the <span class="font-mono text-foreground">BROADCAST_COPY_EMAIL</span> setting.');
    expect(on).not.toContain("Nobody gets a copy right now.");

    feed([ADMINS[0]]);
    const off = renderToStaticMarkup(tree(<BroadcastCopyRecipientsPanel envSet={false} />));
    expect(off).not.toContain("BROADCAST_COPY_EMAIL");
    expect(off).not.toContain("Nobody gets a copy right now.");
  });

  it("says nobody gets a copy when nothing is ticked, no extras and no setting", () => {
    feed([{ ...ADMINS[0], receivesBroadcastCopy: false }]);
    expect(renderToStaticMarkup(tree(<BroadcastCopyRecipientsPanel envSet={false} />))).toContain("Nobody gets a copy right now.");

    feed([{ ...ADMINS[0], receivesBroadcastCopy: false }], [{ id: "x1", email: "extra@example.com" }]);
    expect(renderToStaticMarkup(tree(<BroadcastCopyRecipientsPanel envSet={false} />))).not.toContain("Nobody gets a copy right now.");
  });

  it("ticking PATCHes receivesBroadcastCopy only, and add/remove use the broadcast copy routes", async () => {
    feed([ADMINS[0]], [{ id: "x1", email: "extra@example.com" }]);
    const t = tree(<BroadcastCopyRecipientsPanel envSet={false} />);
    const box = findAll(t, (e) => e.type === "input" && (e.props as { type?: string }).type === "checkbox")[0];
    (box.props as { onChange: (e: unknown) => void }).onChange({ target: { checked: false } });
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/users/u1", expect.objectContaining({ method: "PATCH", body: JSON.stringify({ receivesBroadcastCopy: false }) }));

    const remove = findAll(t, (e) => (e.props as { "aria-label"?: string })["aria-label"] === "Remove extra@example.com")[0];
    (remove.props as { onClick: () => void }).onClick();
    expect(fetchMock).toHaveBeenLastCalledWith("/api/admin/broadcast-copy-recipients/x1", { method: "DELETE" });
  });

  it("the loader hides admins that aren't approved (broadcast copies) but not for the digest", async () => {
    fetchMock.mockImplementation(async (url: string) => ({ ok: true, json: async () => (url === "/api/admin/users" ? ADMINS : []) }));
    const load = async (el: ReactElement) => {
      h.sets = [];
      h.runEffects = true;
      try {
        tree(el);
      } finally {
        h.runEffects = false;
      }
      await new Promise((r) => setTimeout(r, 0));
      return h.sets[0] as typeof ADMINS; // first setter call is setAdmins
    };
    const copy = await load(<RecipientsPanel flag="receivesBroadcastCopy" tickLabel="Receives broadcast copy" extrasUrl="/api/admin/broadcast-copy-recipients" approvedOnly />);
    expect(copy.map((u) => u.name)).toEqual(["Sam Example"]);
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/broadcast-copy-recipients");
    const digest = await load(<DigestRecipientsPanel />);
    expect(digest.map((u) => u.name)).toEqual(["Sam Example", "Jo Example"]);
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/digest-recipients");
  });
});

describe("DigestRecipientsPanel (regression guard)", () => {
  it("renders the digest label and every admin, whatever their status", () => {
    feed(ADMINS);
    const html = renderToStaticMarkup(tree(<DigestRecipientsPanel />));
    expect(html).toContain("Receives digest");
    expect(html).not.toContain("broadcast copy");
    expect(html).toContain("Sam Example");
    expect(html).toContain("Jo Example");
    expect(html).not.toContain("BROADCAST_COPY_EMAIL");
    expect(html).not.toContain("Nobody gets a copy");
  });

  it("ticking PATCHes receivesDigest only", async () => {
    feed([ADMINS[0]], [{ id: "d1", email: "extra@example.com" }]);
    const t = tree(<DigestRecipientsPanel />);
    const box = findAll(t, (e) => e.type === "input" && (e.props as { type?: string }).type === "checkbox")[0];
    (box.props as { onChange: (e: unknown) => void }).onChange({ target: { checked: false } });
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/users/u1", expect.objectContaining({ body: JSON.stringify({ receivesDigest: false }) }));
    const remove = findAll(t, (e) => (e.props as { "aria-label"?: string })["aria-label"] === "Remove extra@example.com")[0];
    (remove.props as { onClick: () => void }).onClick();
    expect(fetchMock).toHaveBeenLastCalledWith("/api/admin/digest-recipients/d1", { method: "DELETE" });
  });

  it("B-457: a refused address shows the route's own error text under the box", async () => {
    const msg = "That doesn't look like an email address.";
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ error: msg }) });
    // Hook order: admins, extras, loading, saving, newEmail, ...
    h.queue = [[ADMINS[0]], [], false, null, "sam@example"];
    h.sets = [];
    const t = tree(<DigestRecipientsPanel />);
    const add = findAll(t, (e) => (e.props as { "aria-label"?: string })["aria-label"] === "Add recipient")[0];
    await (add.props as { onClick: () => Promise<void> }).onClick();
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/digest-recipients", expect.objectContaining({ method: "POST", body: JSON.stringify({ email: "sam@example" }) }));
    expect(h.sets).toContain(msg);

    // ...addError: rendered as given.
    h.queue = [[ADMINS[0]], [], false, null, "sam@example", msg];
    expect(renderToStaticMarkup(tree(<DigestRecipientsPanel />))).toContain("That doesn&#x27;t look like an email address.");
  });
});
