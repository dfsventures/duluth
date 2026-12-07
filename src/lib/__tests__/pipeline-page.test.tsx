import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// B-173 rev 3 (WS181): the Pipeline card's light lines and the entry page. Placeholder data only.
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

import { CloseNote, dialogCheckState, type Check } from "@/components/admin/memos/add-company-dialog";
import { MemoBoardCard } from "@/components/admin/memos/memo-board-card";
import { MemoDossier } from "@/components/admin/memos/memo-dossier";
import { NO_PIPELINE_FIELDS, type MemoRow, type MemoView } from "@/components/admin/memos/types";

const day = 86_400_000;
const ago = (d: number) => new Date(Date.now() - d * day).toISOString();

const row = (over: Partial<MemoRow> = {}): MemoRow => ({
  id: "m1",
  title: "Acme",
  companyId: null,
  companyNamePending: "Acme",
  status: "DRAFT",
  visibility: "TEAM",
  draftedByMarge: false,
  decision: "IN_PROGRESS",
  tags: [],
  version: 1,
  updatedAt: ago(1),
  createdAt: ago(21),
  company: null,
  companyRef: { kind: "pending", name: "Acme" },
  owner: { id: "u1", name: "Sam Example", email: "sam@example.com" },
  canEdit: true,
  ...NO_PIPELINE_FIELDS,
  ...over,
});
const card = (m: MemoRow) => renderToStaticMarkup(<MemoBoardCard memo={m} me="u1" desktop showOwner onMoveTo={() => {}} onHandOver={() => {}} />);

describe("the light card (WS181.4)", () => {
  it("a memo without the new fields renders exactly as before", () => {
    const withSource = row({ source: "Founder Intro" });
    const html = card(withSource);
    expect(html).not.toContain("Founder Intro");
    expect(html).not.toContain(" in Evaluating");
    expect(html).not.toContain("Added ");
    expect(html).toContain('title="Acme"');
  });

  it("shows via, source, deck, time in stage, notes", () => {
    const html = card(
      row({ addedVia: "marge_drop", source: "Founder Intro", deckUrl: "https://example.slack.com/files/U000/F000/deck.pdf", decisionAt: ago(21), notes: "Payments for clinics." })
    );
    expect(html).toContain("via Marge Drop");
    expect(html).toContain("Founder Intro");
    expect(html).toContain("Deck ↗");
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain("Opens in Slack. Only members of the drop channel can open it.");
    expect(html).toContain("3 wk in Evaluating");
    expect(html).toContain("Payments for clinics.");
    expect(html).toMatch(/title="Acme · Added /);
  });

  it("the meta line wraps without an orphan dot: each item leads with its own clipped 12px dot box", () => {
    const html = card(row({ addedVia: "marge_drop", source: "Founder Intro", deckUrl: "https://example.slack.com/files/U000/F000/deck.pdf", decisionAt: ago(1) }));
    expect(html).toContain('class="min-w-0 overflow-x-clip"><span class="-ml-3 flex flex-wrap items-baseline">');
    const dots = html.match(/<span class="inline-flex items-baseline whitespace-nowrap"><span aria-hidden="true" class="inline-block w-3 shrink-0 text-center">·<\/span>/g) ?? [];
    expect(dots).toHaveLength(3); // via, source, Deck: one each, the first always clipped
  });

  it("a hand-added deck link has no Slack tooltip; hand-adds have no via line", () => {
    const html = card(row({ addedVia: "hand", deckUrl: "https://example.com/deck.pdf", decisionAt: ago(2) }));
    expect(html).not.toContain("Opens in Slack");
    expect(html).not.toContain("via ");
    expect(html).toContain("2 d in Evaluating");
  });

  it("Brought by and Dropped again show only when set", () => {
    const html = card(row({ addedVia: "marge_drop", broughtByName: "Sam Example", decisionAt: ago(10), lastDroppedAt: ago(1), decision: "PASSED" }));
    expect(html).toContain("Brought by Sam Example");
    expect(html).toContain("Dropped again");
    const before = card(row({ addedVia: "marge_drop", decisionAt: ago(1), lastDroppedAt: ago(10) }));
    expect(before).not.toContain("Dropped again");
    expect(before).not.toContain("Brought by");
  });

  it("notes are text, never markup", () => {
    const html = card(row({ notes: "<b>bold</b>", decisionAt: ago(1) }));
    expect(html).toContain("&lt;b&gt;bold&lt;/b&gt;");
  });
});

const view = (over: Partial<MemoView> = {}): MemoView =>
  ({
    id: "m1",
    title: "Acme",
    status: "DRAFT",
    visibility: "TEAM",
    draftedByMarge: false,
    importedFromNotion: false,
    decision: "IN_PROGRESS",
    tags: [],
    introDate: null,
    websiteUrl: null,
    round: null,
    ask: null,
    ...NO_PIPELINE_FIELDS,
    createdAt: ago(21),
    introCalls: [],
    version: 1,
    updatedAt: ago(1),
    companyNamePending: "Acme",
    company: null,
    companyRef: { kind: "pending", name: "Acme" },
    owner: { id: "u1", name: "Sam Example", email: "sam@example.com" },
    sections: [
      { key: "summary", title: "Summary", markdown: "", html: "", citations: [], includeInShare: true, version: 1, guidance: "What does it do?" },
      { key: "team", title: "Team section", markdown: "", html: "", citations: [], includeInShare: true, version: 1, guidance: null },
    ],
    canEdit: true,
    canManage: true,
    ...over,
  }) as MemoView;
const noop = () => {};
const page = (m: MemoView, onHandOver?: () => void) =>
  renderToStaticMarkup(
    <MemoDossier memo={m} linked={false} banner={null} onOpenShare={noop} onArchive={noop} onChanged={noop} onEditDetails={noop} onChangeCompany={noop} onHandOver={onHandOver} />
  );

describe("the entry page (WS181.5)", () => {
  it("an Evaluating entry with no text shows the light card and Start the memo, not the empty sections", () => {
    const html = page(view({ addedVia: "hand", notes: "Line one\nLine two", decisionAt: ago(21) }));
    expect(html).toContain('aria-label="Pipeline card"');
    expect(html).toContain("Line one\nLine two");
    expect(html).toContain("3 wk in Evaluating");
    expect(html).toContain("Start the memo");
    expect(html).not.toContain("Team section");
  });

  it("Later and Passed also hide empty sections; Writing memo and Unsorted show them", () => {
    expect(page(view({ decision: "LATER" }))).not.toContain("Team section");
    expect(page(view({ decision: "PASSED" }))).not.toContain("Team section");
    expect(page(view({ decision: "MEMO" }))).toContain("Team section");
    expect(page(view({ decision: null }))).toContain("Team section");
  });

  it("a memo with text (a Notion import) looks as before in any stage", () => {
    const m = view({ importedFromNotion: true, decision: "PASSED", sections: [{ key: "team", title: "Team section", markdown: "Founders.", html: "<p>Founders.</p>", citations: [], includeInShare: true, version: 2, guidance: null }] });
    const html = page(m);
    expect(html).toContain("Team section");
    expect(html).not.toContain("Start the memo");
    expect(html).not.toContain('aria-label="Pipeline card"');
  });

  it("the Marge Drop hint shows on a drop-made entry in Writing memo with no text", () => {
    const hint = "Created from a Marge Drop deck. Ask Marge in a DM to draft it.";
    expect(page(view({ addedVia: "marge_drop", decision: "MEMO" }))).toContain(hint);
    expect(page(view({ addedVia: "marge_drop", decision: "IN_PROGRESS" }))).not.toContain(hint);
    expect(page(view({ addedVia: "hand", decision: "MEMO" }))).not.toContain(hint);
  });

  it("Owned by is a Hand over button for the owner only", () => {
    expect(page(view(), noop)).toMatch(/<button[^>]*title="Hand over…"[^>]*>Owned by Sam Example/);
    expect(page(view({ canManage: false }), noop)).not.toContain('title="Hand over…"');
    expect(page(view())).not.toContain('title="Hand over…"');
  });
});

describe("the Add company dialog's close-name note (WS184, Q172 A)", () => {
  const close: Check = {
    name: "Acme Protocol",
    outcome: {
      kind: "possible_match",
      matches: [
        { memoId: "m1", name: "Acme", stage: "LATER" },
        { memoId: "m2", name: "Acme Labs", stage: null, private: true },
      ],
    },
  };
  const none = { name: "", ids: [] };

  it("the note names each entry with an Open it link, (private) after your own, and the closing line", () => {
    const s = dialogCheckState(close, "Acme Protocol ", none);
    const html = renderToStaticMarkup(<CloseNote close={s.close!} />);
    expect(html).toContain("Is this Acme (Later)? ");
    expect(html).toContain('<a href="/admin/memos/m1"');
    expect(html).toContain("Is this Acme Labs (private)? ");
    expect(html).toContain('<a href="/admin/memos/m2"');
    expect(html.match(/Open it\./g)).toHaveLength(2);
    expect(html).toContain("If it&#x27;s a different company, add it.");
    // One line per match, then the "add it" line on its own.
    expect(html.match(/<li>/g)).toHaveLength(2);
    expect(html).toContain("<p>If it&#x27;s a different company, add it.</p>");
  });

  it("a close name does not refuse (Add stays enabled) and Add sends every entry the note named as notSameAs", () => {
    const s = dialogCheckState(close, "Acme Protocol", none);
    expect(s.refused).toBeNull();
    expect(s.notSameAs).toEqual(["m1", "m2"]);
    // A second note for the same name (a new close entry appeared): Add sends the earlier ids too.
    const again: Check = { name: "Acme Protocol", outcome: { kind: "possible_match", matches: [{ memoId: "m3", name: "Acme AI", stage: "IN_PROGRESS" }] } };
    expect(dialogCheckState(again, "Acme Protocol", { name: "Acme Protocol", ids: ["m1", "m2"] }).notSameAs).toEqual(["m1", "m2", "m3"]);
    // ...but not after the name changed.
    expect(dialogCheckState(null, "Acme Pay", { name: "Acme Protocol", ids: ["m1"] }).notSameAs).toEqual([]);
  });

  it("an exact match or a portfolio company still refuses (Add disabled); a stale check counts for nothing", () => {
    const exact: Check = { name: "Acme", outcome: { kind: "already_in_pipeline", memoId: "m1", stage: "LATER" } };
    expect(dialogCheckState(exact, "Acme", none).refused).toBe(exact);
    expect(dialogCheckState(exact, "Acme", none).close).toBeNull();
    const portfolio: Check = { name: "Globex", outcome: { kind: "in_portfolio", company: { id: "c1", name: "Globex" } } };
    expect(dialogCheckState(portfolio, "Globex", none).refused).toBe(portfolio);
    expect(dialogCheckState(close, "Acme Protocols", none)).toEqual({ close: null, refused: null, notSameAs: [] });
  });
});
