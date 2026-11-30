import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// PLAN-1, WS163 (memo page; the only look since WS168).
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => "/admin/memos/m1",
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { SectionCard } from "@/components/admin/memos/section-card";

// The old memo header (memo-header.tsx) was removed in B-262; the Dossier header is tested in
// memo-dossier.test.tsx.
const noop = () => {};

describe("section card", () => {
  const section = {
    key: "summary",
    title: "Summary",
    markdown: "Placeholder text",
    html: "<p>Placeholder text</p>",
    citations: [],
    includeInShare: true,
    version: 1,
    guidance: null,
  } as unknown as Parameters<typeof SectionCard>[0]["section"];

  it("keeps the section hook and gets the new-look classes", () => {
    const html = renderToStaticMarkup(<SectionCard memoId="m1" section={section} canEdit canManage onChanged={noop} />);
    expect(html).toContain('id="section-summary"');
    expect(html).toContain("memo-section");
    expect(html).toContain("v2:border-t-0");
    expect(html).toContain("text-heading");
  });

});

describe("new-look CSS", () => {
  const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");

  it("the dossier layout rules are scoped to the admin new look and follow the container width", () => {
    const col = css.slice(css.indexOf("Memo page, direction B"), css.indexOf("Printing the memo in the dark theme"));
    expect(col).toContain("@media screen {");
    expect(col).toContain("@container (min-width: 1040px)");
    expect(col).toContain("grid-template-columns: minmax(0, 720px) 296px");
    expect(col).toContain("position: sticky");
    // The group (bar, column, panel) is 1056 wide at most and centred: the shared page frame does that
    // (AppShell width="detail"), so the page keeps no centring rule of its own.
    expect(col).not.toMatch(/\.memo-dossier \{\s*max-width/);    expect(col).toMatch(/html\[data-theme\] \[data-v2-scope\] \.memo-dossier-grid/);
    // The fold rule sits in the screen block, so print always shows every section open. No clamp rule.
    const screenBlock = col.slice(0, col.indexOf("@media screen and (hover: none)"));
    expect(screenBlock).toContain('[data-folded="true"]');
    expect(col).not.toContain("data-clamped");
    expect(col).not.toContain("mask-image");
    // Edit and History: hidden by default, shown on hover or focus, and always only on a real touch
    // screen (hover none AND a coarse pointer), never on "hover: none" alone.
    expect(screenBlock).toMatch(/\.memo-section \.memo-sact \{\s*opacity: 0;/);
    expect(col).toContain(".memo-section:hover .memo-sact");
    expect(col).toContain(".memo-section:focus-within .memo-sact");
    expect(col).toContain("@media screen and (hover: none) and (pointer: coarse)");
    expect(col).not.toMatch(/@media screen and \(hover: none\) \{/);
  });

  it("printing puts light colour tokens back for the dark theme, inside the print scope only", () => {
    const print = css.slice(css.indexOf("Printing the memo in the dark theme"), css.indexOf("End new look"));
    expect(print).toContain("@media print {");
    expect(print).toMatch(/\[data-theme="dark"\] \[data-v2-scope\] \.memo-print-scope \{[^}]*--color-text-primary: #15181D/);
    expect(print).toContain("--color-bg: #FFFFFF");
  });
});
