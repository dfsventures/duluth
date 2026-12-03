"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { LayoutGrid, List, NotebookText, Plus, Settings2 } from "lucide-react";
import { DetailMenu } from "@/components/layout/page-header-menu";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { AddCompanyDialog } from "@/components/admin/memos/add-company-dialog";
import { HandOverDialog } from "@/components/admin/memos/hand-over-dialog";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { TabBar } from "@/components/ui/tab-bar";
import { FilterBar, FilterSearch } from "@/components/ui/filter-bar";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { parseTab } from "@/lib/url-tab";
import { relativeTime } from "@/lib/relative-time";
import { createSequencer } from "@/lib/board-client";
import { matchesQuery } from "@/lib/data-table";
import { MEMO_BOARD_CAP, MEMO_DECISIONS, MEMO_DECISION_LABELS, MEMO_DECISION_NOUN, MEMO_LIST_CAP, MEMO_STATUSES, MEMO_STATUS_LABELS, MEMO_STATUS_NOUN } from "@/lib/memos";
import { COLUMN_LABELS, applyDecision, columnOf, decisionOf, isIdle, resolveView, summaryCounts, type ColumnKey, type MemoView } from "@/lib/memo-board";
import { STATUS_VARIANT, ownerLabel, readError, type LinkTargets, type MemoRow, type Teammate } from "@/components/admin/memos/types";
import { MemoBoard } from "@/components/admin/memos/memo-board";
import { MemoCompanyLabel } from "@/components/admin/memos/memo-company-label";
import { MemoFilters } from "@/components/admin/memos/memo-filters";
import { MemosEmpty } from "@/components/admin/memos/memos-empty";

const VIEW_KEY = "molly.memos.view";
function readStoredView(): string | null {
  try {
    return localStorage.getItem(VIEW_KEY);
  } catch {
    return null; // private window or blocked site data
  }
}
function writeStoredView(v: MemoView) {
  try {
    localStorage.setItem(VIEW_KEY, v);
  } catch {
    /* not persisted */
  }
}

const SEGMENT =
  "underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const SCOPES = ["mine", "team", "all"] as const;
type Scope = (typeof SCOPES)[number];
const TABS = [
  { key: "mine" as const, label: "Mine", hint: "Memos you own, private or shared." },
  { key: "team" as const, label: "Team", hint: "Every memo shared with the team, yours included." },
  { key: "all" as const, label: "Everything", hint: "Your private memos plus everything shared with the team." },
];

export default function MemosClient({ targets, teammates }: { targets: LinkTargets; teammates: Teammate[] }) {
  return (
    <Suspense fallback={null}>
      <MemosInner targets={targets} teammates={teammates} />
    </Suspense>
  );
}

function MemosInner({ targets, teammates }: { targets: LinkTargets; teammates: Teammate[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { data: session } = useSession();
  // B-173 rev 3 (JC-PL-D): the Pipeline opens on Team; ?tab=mine still works.
  const scope: Scope = parseTab(searchParams.get("tab"), SCOPES, "team");
  const [adding, setAdding] = useState(false);
  const [handingOver, setHandingOver] = useState<MemoRow | null>(null);

  const [rows, setRows] = useState<MemoRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [companyId, setCompanyId] = useState("");
  const [status, setStatus] = useState("");
  const [decision, setDecision] = useState("");
  const [unlinked, setUnlinked] = useState(false);

  // JC-MB-A: ?view= wins, then the stored choice, then Board. Null until resolved, so no Board-then-List flash.
  const [view, setView] = useState<MemoView | null>(null);
  const viewParam = searchParams.get("view");
  useEffect(() => {
    setView(resolveView(viewParam, readStoredView()));
  }, [viewParam]);
  function switchView(v: MemoView) {
    setView(v);
    writeStoredView(v);
    const params = new URLSearchParams(searchParams.toString());
    params.set("view", v);
    router.replace(`${pathname}?${params}`, { scroll: false });
  }

  // Decision 5: the Decision filter is List-only; the board never sends it (its value is kept for the way back).
  const apiDecision = view === "list" ? decision : "";

  const loadSeq = useRef(createSequencer()); // F142: only the latest load may write
  const rowsRef = useRef<MemoRow[]>(rows);
  rowsRef.current = rows;

  const load = useCallback(async () => {
    const token = loadSeq.current.next();
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ scope });
      if (companyId.startsWith("c:")) params.set("companyId", companyId.slice(2));
      else if (companyId.startsWith("p:")) params.set("portfolioCompanyId", companyId.slice(2));
      if (status) params.set("status", status);
      if (apiDecision) params.set("decision", apiDecision);
      if (unlinked) params.set("unlinked", "true");
      if (view === "board") params.set("cap", String(MEMO_BOARD_CAP)); // JC-PL-E
      const res = await fetch(`/api/admin/memos?${params}`);
      if (!res.ok) throw new Error("Couldn't load memos.");
      const data: MemoRow[] = await res.json();
      if (!loadSeq.current.isCurrent(token)) return;
      setRows(data);
      setTruncated(res.headers.get("X-Memos-Truncated") === "1");
    } catch (e) {
      if (!loadSeq.current.isCurrent(token)) return;
      setError(e instanceof Error ? e.message : "Couldn't load memos.");
    } finally {
      if (loadSeq.current.isCurrent(token)) setLoading(false);
    }
  }, [scope, companyId, status, apiDecision, unlinked, view]);
  useEffect(() => {
    if (view !== null) void load();
  }, [load, view]);

  const me = session?.user?.id;
  const [idleOnly, setIdleOnly] = useState(false);
  const filtered = !!(companyId || status || unlinked || (view === "list" && decision) || (view === "board" && idleOnly));
  const applyFilters = (patch: Partial<{ companyId: string; status: string; decision: string; unlinked: boolean }>) => {
    if (patch.companyId !== undefined) setCompanyId(patch.companyId);
    if (patch.status !== undefined) setStatus(patch.status);
    if (patch.decision !== undefined) setDecision(patch.decision);
    if (patch.unlinked !== undefined) setUnlinked(patch.unlinked);
  };
  const clearFilters = () => {
    setCompanyId("");
    setStatus("");
    setDecision("");
    setUnlinked(false);
    setIdleOnly(false);
  };

  // Board search: the same ?q= and haystack as the list's DataTable, so it carries across views.
  const q = (searchParams.get("q") ?? "").slice(0, 200);
  const [qInput, setQInput] = useState(q);
  const lastWrittenQ = useRef(q);
  useEffect(() => {
    if (q !== lastWrittenQ.current) {
      lastWrittenQ.current = q;
      setQInput(q);
    }
  }, [q]);
  useEffect(() => {
    if (view !== "board" || qInput === q) return;
    const t = setTimeout(() => {
      lastWrittenQ.current = qInput;
      const params = new URLSearchParams(searchParams.toString());
      if (qInput) params.set("q", qInput);
      else params.delete("q");
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    }, 250);
    return () => clearTimeout(t);
  }, [qInput, q, view, searchParams, router, pathname]);
  const boardRows = useMemo(
    () => rows.filter((m) => matchesQuery([m.title, m.companyRef.kind === "none" ? null : m.companyRef.name], q)),
    [rows, q]
  );

  const counts = useMemo(() => summaryCounts(boardRows), [boardRows]);
  const shownRows = useMemo(() => (idleOnly ? boardRows.filter((m) => isIdle(m)) : boardRows), [boardRows, idleOnly]);

  // WS142.6: optimistic move with Undo. Undo is a second move that reads the fresh version from rowsRef.
  const [announcement, setAnnouncement] = useState("");
  const [landedId, setLandedId] = useState<string | null>(null);
  const landedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (landedTimer.current && clearTimeout(landedTimer.current)), []);
  const flashLanded = (id: string) => {
    setLandedId(id);
    if (landedTimer.current) clearTimeout(landedTimer.current);
    landedTimer.current = setTimeout(() => setLandedId(null), 900);
  };

  async function move(id: string, to: ColumnKey, opts: { undo?: boolean } = {}): Promise<void> {
    const row = rowsRef.current.find((r) => r.id === id);
    if (!row || !row.canEdit || columnOf(row.decision) === to) return;
    const snapshot = rowsRef.current;
    const label = COLUMN_LABELS[to];
    loadSeq.current.invalidate(); // an older in-flight load must not undo the optimistic move
    setLoading(false);
    setRows(applyDecision(snapshot, id, decisionOf(to)));
    flashLanded(id);
    setAnnouncement(`"${row.title}" moved to ${label}.`);
    try {
      const res = await fetch(`/api/admin/memos/${id}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision: decisionOf(to), expectedVersion: row.version, ...(opts.undo ? { undo: true } : {}) }),
      });
      if (res.ok) {
        const saved: { decision: MemoRow["decision"]; version: number } = await res.json();
        setRows((cur) => applyDecision(cur, id, saved.decision, saved.version));
        if (!opts.undo) {
          toast.undo(`"${row.title}" moved to ${label}.`, () => void move(id, columnOf(row.decision), { undo: true }));
        }
        return;
      }
      const failed = `Couldn't move "${row.title}". Check your connection and try again.`;
      const message = await readError(res, failed);
      setRows(snapshot);
      if (res.status === 409) {
        // Someone changed the memo meanwhile. The same version would fail again, so no Retry.
        toast.error(`Someone else just updated "${row.title}". Reload to see the latest, then move it again.`, { action: { label: "Reload", onClick: () => void load() } });
      } else if (res.status === 403 || res.status === 404) {
        toast.error(message);
        void load(); // made private, archived or moved out of reach
      } else {
        toast.error(`Couldn't move "${row.title}". Check your connection and try again.`, { retry: () => void move(id, to, opts) });
      }
    } catch {
      setRows(snapshot);
      toast.error(`Couldn't move "${row.title}". Check your connection and try again.`, { retry: () => void move(id, to, opts) });
    }
  }

  const columns = useMemo<DataTableColumn<MemoRow>[]>(
    () => [
      {
        key: "title",
        header: "Memo",
        sortValue: (m) => m.title.toLowerCase(),
        cell: (m) => (
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-foreground">{m.title}</span>
            {m.draftedByMarge && <Badge variant="info">Drafted by Marge</Badge>}
          </span>
        ),
      },
      {
        key: "company",
        header: "Company",
        sortValue: (m) => (m.companyRef.kind === "none" ? "" : m.companyRef.name).toLowerCase(),
        mobile: "meta",
        cell: (m) => <MemoCompanyLabel companyRef={m.companyRef} />,
      },
      {
        key: "status",
        header: MEMO_STATUS_NOUN,
        sortValue: (m) => MEMO_STATUSES.indexOf(m.status),
        mobile: "badge",
        cell: (m) => <Badge variant={STATUS_VARIANT[m.status]}>{MEMO_STATUS_LABELS[m.status]}</Badge>,
      },
      {
        key: "decision",
        header: MEMO_DECISION_NOUN,
        sortValue: (m) => (m.decision ? MEMO_DECISIONS.indexOf(m.decision) : MEMO_DECISIONS.length),
        mobile: "meta",
        cell: (m) => (m.decision ? <Badge variant="neutral">{MEMO_DECISION_LABELS[m.decision]}</Badge> : <span className="text-muted-foreground">—</span>),
      },
      {
        key: "owner",
        header: "Owner",
        sortValue: (m) => ownerLabel(m.owner).toLowerCase(),
        mobile: "meta",
        cell: (m) => (m.owner.id === me ? "You" : ownerLabel(m.owner)),
      },
      {
        key: "visibility",
        header: "Visibility",
        sortValue: (m) => m.visibility,
        mobile: "meta",
        cell: (m) => <Badge variant={m.visibility === "TEAM" ? "info" : "neutral"}>{m.visibility === "TEAM" ? "Team" : "Private"}</Badge>,
      },
      {
        key: "updated",
        header: "Updated",
        sortValue: (m) => m.updatedAt,
        firstDir: "desc",
        mobile: "meta",
        cell: (m) => <span title={new Date(m.updatedAt).toLocaleString()}>{relativeTime(m.updatedAt)}</span>,
      },
    ],
    [me]
  );

  // "6 memos · 1 in review · 2 idle": the filter bar's right-hand meta.
  const countsLine =
    !(loading && rows.length === 0) && !error && boardRows.length > 0 ? (
      <p className="mb-3 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground v2:mb-0 v2:ml-auto v2:text-meta">
        <span>{`${counts.total} ${counts.total === 1 ? "company" : "companies"}`}</span>
        {(counts.inReview > 0 || status === "IN_REVIEW") && (
          <>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              aria-pressed={status === "IN_REVIEW"}
              onClick={() => applyFilters({ status: status === "IN_REVIEW" ? "" : "IN_REVIEW" })}
              className={cn(SEGMENT, status === "IN_REVIEW" && "font-medium text-foreground")}
            >
              {counts.inReview} in review
            </button>
          </>
        )}
        {(counts.idle > 0 || idleOnly) && (
          <>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              aria-pressed={idleOnly}
              onClick={() => setIdleOnly((v) => !v)}
              className={cn(SEGMENT, idleOnly && "font-medium text-foreground")}
            >
              {counts.idle} idle
            </button>
          </>
        )}
      </p>
    ) : null;

  return (
    <AppShell width="wide">
      <PageHeader
        title="Pipeline"
        description="Every company the team is talking to, from first conversation to investment memo."
        action={
          <div className="flex items-center gap-3">
            {/* Phones: Memo template moves into the ⋯ menu (as PageHeaderMenu does), so the row fits. */}
            <Button variant="secondary" className="max-md:hidden" onClick={() => router.push("/admin/memos/template")}>
              <Settings2 className="h-4 w-4" />
              Memo template
            </Button>
            <Button onClick={() => setAdding(true)}>
              <Plus className="h-4 w-4" />
              Add company
            </Button>
            {/* WS181.3: "New memo" moves into the header's ⋯ menu, unchanged. */}
            <DetailMenu>
              <DropdownMenuItem onSelect={() => router.push("/admin/memos/new")}>
                <NotebookText aria-hidden className="h-3.5 w-3.5" />
                New memo
              </DropdownMenuItem>
              <DropdownMenuItem className="md:hidden" onSelect={() => router.push("/admin/memos/template")}>
                <Settings2 aria-hidden className="h-3.5 w-3.5" />
                Memo template
              </DropdownMenuItem>
            </DetailMenu>
          </div>
        }
      />
      {adding && (
        <AddCompanyDialog
          targets={targets}
          onClose={() => setAdding(false)}
          onAdded={async (id) => {
            await load();
            flashLanded(id);
          }}
        />
      )}
      {handingOver && (
        <HandOverDialog
          memoId={handingOver.id}
          title={handingOver.title}
          version={handingOver.version}
          ownerId={handingOver.owner.id}
          teammates={teammates}
          onClose={() => setHandingOver(null)}
          onDone={() => void load()}
        />
      )}

      {/* New look (audit #34): the view switch shares the tabs' row, right-aligned, 28 high. */}
      {/* Page types v1 (D12): the hairline runs under the whole row; 16 to the filter row. */}
      {/* Phones: the switch wraps under the tabs, so the hairline belongs to the tab row, not the wrapper. */}
      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-border v2:mb-4 v2:items-center max-md:v2:border-b-0">
        <TabBar tabs={TABS} active={scope} fallback="team" label="Memo lists" className="mb-0 border-b-0 v2:mb-0 max-md:v2:w-full max-md:v2:border-b" />
        <div role="group" aria-label="Memo view" className="flex gap-1.5 pb-1.5 v2:pb-0">
          {(
            [
              { key: "board", label: "Board", Icon: LayoutGrid },
              { key: "list", label: "List", Icon: List },
            ] as const
          ).map(({ key, label, Icon }) => (
            <button
              key={key}
              type="button"
              aria-pressed={view === key}
              onClick={() => switchView(key)}
              className={cn(
                "inline-flex h-8 items-center justify-center gap-1.5 rounded-chip border px-2.5 text-[13px] transition-colors v2:h-7 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                view === key
                  ? "border-foreground bg-foreground text-background v2:border-transparent v2:bg-sel v2:font-medium v2:text-foreground"
                  : "border-border bg-card text-secondary hover:border-[var(--color-border-hover)] hover:text-foreground"
              )}
            >
              <Icon aria-hidden="true" className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {truncated && view !== null && (
        <p className="mb-3 text-sm text-muted-foreground">{`Showing the ${view === "board" ? MEMO_BOARD_CAP : MEMO_LIST_CAP} most recently updated memos. Use the filters to narrow.`}</p>
      )}

      {/* Announces moves for screen readers (the card changes place silently). */}
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>

      {view === "board" ? (
        <>
          {/* Page types v1: the shared filter row (search 320, filters left, counts at the right end). */}
          <FilterBar
            label="Filter memos"
            chips={[]}
            onOpen={() => {}}
            onRemove={() => {}}
            onClearAll={() => {
              clearFilters();
              setQInput("");
            }}
            showClear={false}
            leading={
              <FilterSearch
                id="memo-board-search"
                label="Search companies"
                value={qInput}
                onChange={setQInput}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && qInput) setQInput("");
                }}
                placeholder="Search companies"
                hint={false}
              />
            }
            filters={
              <MemoFilters
                targets={targets}
                companyId={companyId}
                status={status}
                decision={decision}
                unlinked={unlinked}
                showDecision={false}
                onChange={applyFilters}
              />
            }
            trailing={countsLine}
          />
          {loading && rows.length === 0 ? (
            <p role="status" className="py-10 text-center text-sm text-muted-foreground">
              Loading memos…
            </p>
          ) : error ? (
            <div className="py-10 text-center">
              <p className="mb-3 text-sm text-muted-foreground">{error}</p>
              <Button variant="secondary" onClick={() => void load()}>
                Try again
              </Button>
            </div>
          ) : shownRows.length === 0 ? (
            <MemosEmpty filtered={filtered || !!q} scope={scope} onClear={() => { clearFilters(); setQInput(""); }} />
          ) : (
            <MemoBoard
              rows={shownRows}
              me={me}
              showOwner={scope !== "mine"}
              onMove={(id, to) => void move(id, to)}
              onHandOver={(id) => setHandingOver(rowsRef.current.find((r) => r.id === id) ?? null)}
              landedId={landedId}
            />
          )}
        </>
      ) : (
        <DataTable<MemoRow>
          label="Pipeline"
          noun="memo"
          rows={view === "list" ? rows : []}
          rowKey={(m) => m.id}
          columns={columns}
          rowHref={(m) => `/admin/memos/${m.id}`}
          defaultSort={{ key: "updated", dir: "desc" }}
          searchText={(m) => [m.title, m.companyRef.kind === "none" ? null : m.companyRef.name]}
          searchPlaceholder="Search companies"
          loading={loading || view === null}
          error={error}
          onRetry={load}
          minWidth={720}
          toolbarExtra={
            <MemoFilters
              targets={targets}
              companyId={companyId}
              status={status}
              decision={decision}
              unlinked={unlinked}
              showDecision
              onChange={applyFilters}
            />
          }
          empty={<MemosEmpty filtered={filtered} scope={scope} onClear={clearFilters} />}
        />
      )}
    </AppShell>
  );
}
