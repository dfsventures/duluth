import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// WS172 (B-171): editors and create forms in the new look. Every new-look class is a `v2:` variant,
// so the old-look classes must all still be there. Placeholder data only.
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/broadcasts/b1",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(""),
}));

import { ComposerTopBar } from "@/components/composer/composer-top-bar";
import { ComposerTitleField } from "@/components/composer/composer-title-field";
import { FIELD_LABEL_V2, Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { EDITOR_COLUMN, EDITOR_SECTION_BODY, EDITOR_SECTION_CARD } from "@/lib/editor-styles";

describe("composer bar", () => {
  const html = renderToStaticMarkup(
    <ComposerTopBar
      draftLabel="Draft"
      saveStateLabel="Saved"
      secondaryActions={<button>Save</button>}
      publishLabel="Send"
      onPublishClick={() => {}}
      overflowItems={[{ label: "Delete draft", onClick: () => {} }]}
    />
  );

  it("keeps the old-look rule, mono label and every action", () => {
    expect(html).toContain("border-b pb-4");
    expect(html).toContain("font-mono text-xs uppercase");
    expect(html).toContain("Draft");
    expect(html).toContain("Save");
    expect(html).toContain(">Send<");
    expect(html).toContain('aria-label="More actions"');
  });

  it("drops the rule and the mono caps only under v2", () => {
    // Audit #8 / #20: the bar is now the page header's sticky bar (hairline from .shell-header).
    expect(html).toContain("shell-header");
    expect(html).toContain("v2:normal-case");
    expect(html).toContain("v2:font-sans");
  });
});

describe("composer bar icon (B-221)", () => {
  it("draws the primary's icon before its label when given one", () => {
    const html = renderToStaticMarkup(
      <ComposerTopBar draftLabel="Not saved yet" publishLabel="Generate digest" publishIcon={<svg data-testid="spark" />} onPublishClick={() => {}} />
    );
    expect(html).toMatch(/<svg data-testid="spark"[^>]*><\/svg>Generate digest/);
  });

  it("draws no icon by default", () => {
    const html = renderToStaticMarkup(<ComposerTopBar draftLabel="Draft" publishLabel="Send" onPublishClick={() => {}} />);
    expect(html).toContain(">Send<");
    expect(html).not.toContain("<svg data-testid");
  });
});

describe("field labels (B-221)", () => {
  it("are 14px under the new look only, and keep the old-look .label class", () => {
    expect(FIELD_LABEL_V2.split(" ").every((c) => c.startsWith("v2:"))).toBe(true);
    for (const html of [
      renderToStaticMarkup(<Input id="f1" label="Company name" />),
      renderToStaticMarkup(<Textarea id="f2" label="Description" />),
      renderToStaticMarkup(
        <Select id="f3" label="Funding stage">
          <option value="">Select a stage</option>
        </Select>
      ),
    ]) {
      expect(html).toContain(`class="label ${FIELD_LABEL_V2}"`);
    }
  });
});

describe("composer title field", () => {
  it("keeps the display title and mono period, and sets sans under v2", () => {
    const html = renderToStaticMarkup(<ComposerTitleField title="Placeholder" onTitleChange={() => {}} period="2026-Q3" onPeriodChange={() => {}} />);
    expect(html).toContain("font-display text-3xl");
    expect(html).toContain("font-mono text-sm");
    expect(html).toContain("v2:font-sans");
    // Page types v1 (D18): the document title is 28/36 under the new look.
    expect(html).toContain("v2:text-doc-title");
  });

  it("marks both fields for the focus underline (B-273)", () => {
    const html = renderToStaticMarkup(<ComposerTitleField title="Placeholder" onTitleChange={() => {}} period="2026-Q3" onPeriodChange={() => {}} />);
    expect(html.match(/class="title-field /g)?.length).toBe(2);
  });
});

describe("editor class strings", () => {
  it("are all v2 variants, so the old look cannot match them", () => {
    for (const s of [EDITOR_COLUMN, EDITOR_SECTION_BODY, EDITOR_SECTION_CARD]) {
      for (const c of s.split(" ")) expect(c.startsWith("v2:")).toBe(true);
    }
  });

  it("put the editing column at 720 and unbox a card", () => {
    expect(EDITOR_COLUMN).toContain("v2:max-w-[720px]");
    expect(EDITOR_SECTION_CARD).toContain("v2:border-0");
    expect(EDITOR_SECTION_CARD).toContain("v2:p-0");
  });
});
