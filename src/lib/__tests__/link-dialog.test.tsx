import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";

// B-481: the rich editor's link box (replaces window.prompt).

// Render the dialog inline (Radix portals render nothing on the server) and keep
// the props Radix would act on, so Escape and the open-focus step can be driven.
const captured: {
  onOpenChange?: (open: boolean) => void;
  onOpenAutoFocus?: (e: { preventDefault: () => void }) => void;
} = {};
vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ children, onOpenChange }: { children: ReactNode; onOpenChange: (o: boolean) => void }) => {
    captured.onOpenChange = onOpenChange;
    return <div>{children}</div>;
  },
  DialogContent: ({
    title,
    children,
    onOpenAutoFocus,
  }: {
    title: string;
    children: ReactNode;
    onOpenAutoFocus: (e: { preventDefault: () => void }) => void;
  }) => {
    captured.onOpenAutoFocus = onOpenAutoFocus;
    return (
      <div>
        <h2>{title}</h2>
        {children}
      </div>
    );
  },
  DialogBody: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogFooter: ({ children }: { children: ReactNode }) => <footer>{children}</footer>,
}));

import { LinkDialog, resolveLinkSave, submitLink, focusAndSelect } from "@/components/ui/link-dialog";
import { LINK_ERROR_MESSAGE } from "@/lib/editor-link";

const noop = () => {};
const render = (props: Partial<Parameters<typeof LinkDialog>[0]> = {}) =>
  renderToStaticMarkup(
    <LinkDialog initialHref="" hasLink={false} onSave={noop} onRemove={noop} onCancel={noop} {...props} />
  );

const actions = () => ({ onSave: vi.fn(), onRemove: vi.fn(), onCancel: vi.fn(), setError: vi.fn() });

beforeEach(() => {
  captured.onOpenChange = undefined;
  captured.onOpenAutoFocus = undefined;
});

describe("LinkDialog contents", () => {
  it("has the title, the labelled field with its placeholder, Save and Cancel", () => {
    const html = render();
    expect(html).toContain("<h2>Link</h2>");
    expect(html).toMatch(/<label for="([^"]+)"[^>]*>Web address<\/label>/);
    const id = /<label for="([^"]+)"/.exec(html)![1];
    expect(html).toContain(`id="${id}"`);
    expect(html).toContain('placeholder="https://example.com"');
    expect(html).toContain(">Save</button>");
    expect(html).toContain(">Cancel</button>");
  });

  it("opens with the existing address in the field", () => {
    const html = render({ initialHref: "https://dfs.vc/team", hasLink: true });
    expect(html).toContain('value="https://dfs.vc/team"');
  });

  it("starts empty (placeholder only) when the selection isn't in a link", () => {
    expect(render()).toContain('value=""');
  });

  it("shows Remove link only when the selection is inside a link", () => {
    expect(render({ hasLink: true, initialHref: "https://dfs.vc" })).toContain(">Remove link</button>");
    expect(render()).not.toContain("Remove link");
  });

  it("Enter in the field submits: the field and a submit Save share one form; Cancel and Remove link don't submit", () => {
    const html = render({ hasLink: true, initialHref: "https://dfs.vc" });
    const form = /<form[^>]*>([\s\S]*)<\/form>/.exec(html)![1];
    expect(form).toContain("<input");
    expect(form).toMatch(/<button [^>]*type="submit"[^>]*>Save<\/button>/);
    expect(form).toMatch(/<button [^>]*type="button"[^>]*>Cancel<\/button>/);
    expect(form).toMatch(/<button [^>]*type="button"[^>]*>Remove link<\/button>/);
    // No browser URL check gets in the way of our own message. Attribute names are case-insensitive in
    // HTML: React 18 printed "novalidate", React 19 prints "noValidate"; the browser reads both the same.
    expect(html).toMatch(/<form [^>]*novalidate=""/i);
    expect(html).toContain('type="text"');
  });

  it("shows the error under the field, marked invalid", () => {
    const html = render({ initialHref: "not a link", initialError: LINK_ERROR_MESSAGE });
    expect(html).toContain("That doesn&#x27;t look like a web address.");
    expect(html).toContain('aria-invalid="true"');
    expect(html).toMatch(/aria-describedby="[^"]+-error"/);
  });

  it("Esc (Radix closes the dialog) cancels", () => {
    const onCancel = vi.fn();
    render({ onCancel });
    captured.onOpenChange!(false);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("takes over the open focus step so the field gets focus", () => {
    render();
    const e = { preventDefault: vi.fn() };
    captured.onOpenAutoFocus!(e);
    expect(e.preventDefault).toHaveBeenCalled();
  });
});

describe("focusAndSelect", () => {
  it("focuses the field and selects its text, so typing replaces the old address", () => {
    const calls: string[] = [];
    focusAndSelect({ focus: () => calls.push("focus"), select: () => calls.push("select") });
    expect(calls).toEqual(["focus", "select"]);
  });

  it("does nothing without a field", () => {
    expect(() => focusAndSelect(null)).not.toThrow();
  });
});

describe("Save", () => {
  it("adds https:// to a schemeless address", () => {
    expect(resolveLinkSave("example.com", false)).toEqual({ kind: "set", href: "https://example.com" });
    const a = actions();
    submitLink("  dfs.vc/team ", true, a);
    expect(a.onSave).toHaveBeenCalledWith("https://dfs.vc/team");
    expect(a.onRemove).not.toHaveBeenCalled();
    expect(a.onCancel).not.toHaveBeenCalled();
  });

  it("keeps a full address as typed", () => {
    expect(resolveLinkSave("mailto:hello@dfs.vc", false)).toEqual({ kind: "set", href: "mailto:hello@dfs.vc" });
  });

  it("empty field inside a link removes the link", () => {
    expect(resolveLinkSave("", true)).toEqual({ kind: "unlink" });
    const a = actions();
    submitLink("   ", true, a);
    expect(a.onRemove).toHaveBeenCalledTimes(1);
    expect(a.onSave).not.toHaveBeenCalled();
  });

  it("empty field with no link just closes", () => {
    expect(resolveLinkSave("", false)).toEqual({ kind: "close" });
    const a = actions();
    submitLink("", false, a);
    expect(a.onCancel).toHaveBeenCalledTimes(1);
    expect(a.onRemove).not.toHaveBeenCalled();
  });

  it("invalid input shows the error and stays open (no save, no close)", () => {
    for (const bad of ["javascript:alert(1)", "hello", "two words"]) {
      const a = actions();
      submitLink(bad, true, a);
      expect(a.setError, bad).toHaveBeenCalledWith(LINK_ERROR_MESSAGE);
      expect(a.onSave).not.toHaveBeenCalled();
      expect(a.onRemove).not.toHaveBeenCalled();
      expect(a.onCancel).not.toHaveBeenCalled();
    }
  });
});
