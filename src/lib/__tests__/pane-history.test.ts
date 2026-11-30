import { describe, expect, it } from "vitest";
import { buildOpenQuery, openHistoryStep, type PaneHistoryEntry } from "../split-view";

// B-287: on a phone the back gesture closes the open pane instead of leaving the page.

const base = { pathname: "/admin/companies", entry: null as PaneHistoryEntry | null };

describe("openHistoryStep", () => {
  it("pushes one entry when a phone opens the pane", () => {
    expect(openHistoryStep({ ...base, phone: true, currentOpen: null, nextId: "c1", targetHref: "/admin/companies?open=c1" })).toBe("push");
  });

  it("never adds history on a desktop", () => {
    expect(openHistoryStep({ ...base, phone: false, currentOpen: null, nextId: "c1", targetHref: "/admin/companies?open=c1" })).toBe("replace");
    expect(openHistoryStep({ ...base, phone: false, currentOpen: "c1", nextId: null, targetHref: "/admin/companies" })).toBe("replace");
  });

  it("replaces when another record opens while the pane is open (no stacking)", () => {
    const entry = { pathname: "/admin/companies", fromHref: "/admin/companies" };
    expect(openHistoryStep({ ...base, entry, phone: true, currentOpen: "c1", nextId: "c2", targetHref: "/admin/companies?open=c2" })).toBe("replace");
  });

  it("goes back on close when the entry below is the list it closes to", () => {
    const entry = { pathname: "/admin/companies", fromHref: "/admin/companies?filter=behind" };
    expect(openHistoryStep({ ...base, entry, phone: true, currentOpen: "c2", nextId: null, targetHref: "/admin/companies?filter=behind" })).toBe("back");
  });

  it("still goes back if the window grew to desktop width while the pane was open", () => {
    const entry = { pathname: "/admin/companies", fromHref: "/admin/companies" };
    expect(openHistoryStep({ ...base, entry, phone: false, currentOpen: "c1", nextId: null, targetHref: "/admin/companies" })).toBe("back");
  });

  it("replaces on close when nothing was pushed (reload, or opened on a desktop)", () => {
    expect(openHistoryStep({ ...base, phone: true, currentOpen: "c1", nextId: null, targetHref: "/admin/companies" })).toBe("replace");
  });

  it("replaces on close when the list changed underneath (other filters, other page)", () => {
    const entry = { pathname: "/admin/companies", fromHref: "/admin/companies" };
    expect(openHistoryStep({ ...base, entry, phone: true, currentOpen: "c1", nextId: null, targetHref: "/admin/companies?q=acme" })).toBe("replace");
    expect(openHistoryStep({ ...base, entry, pathname: "/admin/links", phone: true, currentOpen: "c1", nextId: null, targetHref: "/admin/links" })).toBe("replace");
  });

  it("does nothing special when closing an already-closed pane", () => {
    const entry = { pathname: "/admin/companies", fromHref: "/admin/companies" };
    expect(openHistoryStep({ ...base, entry, phone: true, currentOpen: null, nextId: null, targetHref: "/admin/companies" })).toBe("replace");
  });
});

/** A browser history in miniature, driven the way useOpenParam drives the real one. */
function simulate(phone: () => boolean) {
  const stack = ["/admin/other", "/admin/companies"];
  let index = 1;
  let entry: PaneHistoryEntry | null = null;
  const pathname = "/admin/companies";
  const current = () => new URL(stack[index], "https://example.test");
  const open = () => current().searchParams.get("open");
  const setOpen = (id: string | null) => {
    const params = current().searchParams;
    const targetHref = `${pathname}${buildOpenQuery(params, id)}`;
    const step = openHistoryStep({ phone: phone(), currentOpen: open(), nextId: id, entry, pathname, targetHref });
    if (step === "push") {
      entry = { pathname, fromHref: `${pathname}${buildOpenQuery(params, null)}` };
      stack.splice(index + 1, stack.length, targetHref);
      index += 1;
    } else if (step === "back") {
      entry = null;
      back();
    } else {
      stack[index] = targetHref;
    }
  };
  const back = () => {
    index -= 1;
    if (open() == null) entry = null;
  };
  return { setOpen, back, open, href: () => stack[index], length: () => stack.length };
}

describe("phone pane history, end to end", () => {
  it("open, switch rows, back gesture: the pane closes, then the next back leaves the page", () => {
    const h = simulate(() => true);
    h.setOpen("c1");
    h.setOpen("c2");
    h.setOpen("c3");
    expect(h.length()).toBe(3);
    h.back();
    expect(h.open()).toBeNull();
    expect(h.href()).toBe("/admin/companies");
    h.back();
    expect(h.href()).toBe("/admin/other");
  });

  it("closing with the pane's Back button or Esc leaves no stale entry", () => {
    const h = simulate(() => true);
    h.setOpen("c1");
    h.setOpen(null);
    expect(h.href()).toBe("/admin/companies");
    h.back();
    expect(h.href()).toBe("/admin/other");
  });

  it("a desktop never adds an entry", () => {
    const h = simulate(() => false);
    h.setOpen("c1");
    h.setOpen("c2");
    h.setOpen(null);
    expect(h.length()).toBe(2);
    expect(h.href()).toBe("/admin/companies");
  });

  it("opening on a phone and closing after widening to desktop still leaves no stale entry", () => {
    let phone = true;
    const h = simulate(() => phone);
    h.setOpen("c1");
    phone = false;
    h.setOpen(null);
    expect(h.href()).toBe("/admin/companies");
    h.back();
    expect(h.href()).toBe("/admin/other");
  });
});
