"use client";

import { Suspense, useCallback, useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { buildOpenQuery, escapeBelongsToField, openHistoryStep, parseOpenParam, type PaneHistoryEntry } from "@/lib/split-view";
import { isTopEscLayer, readEscLayers } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";

/**
 * The history entry the open phone pane pushed, if any (B-287). One page shows one list, so a
 * module value is enough; it is dropped when the pane closes or the list page goes away.
 */
let paneEntry: PaneHistoryEntry | null = null;

/**
 * The open record, kept in the address as ?open=<id> so a reload (or a link) reopens it. Changing
 * it uses router.replace, so it adds no history entry and does not navigate, except on a phone
 * (B-287): opening the pane there pushes one entry, so the back gesture closes the pane, and
 * closing it goes back to that entry (openHistoryStep in lib/split-view). Other query params (the
 * table's search, filter and sort) are kept. Needs a <Suspense> above it, as every
 * useSearchParams does.
 */
export function useOpenParam(): [string | null, (id: string | null) => void] {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const open = parseOpenParam(searchParams.get("open"));
  const setOpen = useCallback(
    (id: string | null) => {
      const targetHref = `${pathname}${buildOpenQuery(searchParams, id)}`;
      const step = openHistoryStep({ phone: isPhone(), currentOpen: open, nextId: id, entry: paneEntry, pathname, targetHref });
      if (step === "push") {
        paneEntry = { pathname, fromHref: `${pathname}${buildOpenQuery(searchParams, null)}` };
        router.push(targetHref, { scroll: false });
      } else if (step === "back") {
        paneEntry = null;
        window.history.back();
      } else {
        router.replace(targetHref, { scroll: false });
      }
    },
    [router, pathname, searchParams, open]
  );
  // Closed by any route (the back gesture included): the pushed entry is spent.
  useEffect(() => {
    if (open == null) paneEntry = null;
  }, [open]);
  // Leaving the list (say, to the full page with `o`): a later close must not go back to it.
  useEffect(
    () => () => {
      paneEntry = null;
    },
    []
  );
  return [open, setOpen];
}

/**
 * Gives its children the open id and its setter, and holds the <Suspense> boundary that
 * useSearchParams needs while the page is prerendered. Wrapping just the list area (not the
 * whole page) keeps the page's own shell and header in the server HTML exactly as under the old
 * look. `fallback` should be what the list shows while it waits (a skeleton).
 */
export function OpenParam({
  fallback,
  children,
}: {
  fallback?: React.ReactNode;
  children: (open: string | null, setOpen: (id: string | null) => void) => React.ReactNode;
}) {
  return (
    <Suspense fallback={fallback ?? null}>
      <OpenParamInner>{children}</OpenParamInner>
    </Suspense>
  );
}

function OpenParamInner({ children }: { children: (open: string | null, setOpen: (id: string | null) => void) => React.ReactNode }) {
  const [open, setOpen] = useOpenParam();
  return <>{children(open, setOpen)}</>;
}

/** Phones, where the pane is a full-screen sheet (globals.css, [data-split-pane]). Keep in step with it. */
export const PHONE_PANE_QUERY = "(max-width: 767px)";

function isPhone(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(PHONE_PANE_QUERY).matches;
}

interface SplitViewProps {
  /** The list (a DataTable with onOpenRow). */
  list: React.ReactNode;
  /** A <DetailPane>. Null when there is no record to show. */
  pane: React.ReactNode;
  /** Id of the open record, from useOpenParam. */
  open: string | null;
  onClose: () => void;
  /** Names the pane for assistive tech (the record's title). */
  paneLabel?: string;
}

/**
 * List and detail pane (PLAN-1, WS160, pattern 1). The pane is min(58%, 620px) wide on the `pane` surface and slides in over
 * 160ms; the list stays beside it (on a phone the pane covers it, with a Back button). Esc closes
 * the pane first, so it is one layer at a time: a dialog or menu that is open handles its own Esc,
 * and a text field keeps it. Opening from the keyboard or a click moves focus into the pane, so
 * its buttons are a Tab away; reopening from a reload does not take focus.
 *
 * On a phone (B-273) the pane is a full-screen sheet over the whole page (globals.css), the list
 * behind it is inert, focus always moves into it, and Esc or its Back button closes it. When it
 * closes with focus inside, focus goes back to where it was before (the row), not to the page top.
 */
export function SplitView({ list, pane, open, onClose, paneLabel }: SplitViewProps) {
  const showPane = open != null && pane != null;
  const asideRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const wasShown = useRef(false);
  const returnTo = useRef<HTMLElement | null>(null);

  // On a phone the sheet covers the list, so the list leaves the Tab order and the screen reader
  // while it is open (inert). Re-checked when the window crosses the phone width.
  useEffect(() => {
    const el = listRef.current;
    if (!el || !showPane || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(PHONE_PANE_QUERY);
    const apply = () => (mq.matches ? el.setAttribute("inert", "") : el.removeAttribute("inert"));
    apply();
    mq.addEventListener?.("change", apply);
    return () => {
      mq.removeEventListener?.("change", apply);
      el.removeAttribute("inert");
    };
  }, [showPane]);

  useEffect(() => {
    if (!showPane) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (escapeBelongsToField(e.target as HTMLElement | null)) return;
      // The phone drawer (or any other layer above the pane) closes first (PLAN-1, WS164).
      if (!isTopEscLayer("pane", readEscLayers(document))) return;
      e.preventDefault();
      onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [showPane, onClose]);

  useEffect(() => {
    if (showPane && !wasShown.current) {
      const active = document.activeElement;
      returnTo.current = active instanceof HTMLElement && active !== document.body ? active : null;
      // On a phone the pane covers everything, so focus always goes into it (B-273).
      if (isPhone() || (active && active !== document.body && active.closest("[data-datatable]"))) asideRef.current?.focus();
    } else if (!showPane && wasShown.current) {
      // The pane is gone; if focus went with it, put it back where it was (B-273).
      const back = returnTo.current;
      returnTo.current = null;
      if (back?.isConnected && (!document.activeElement || document.activeElement === document.body)) back.focus({ preventScroll: true });
    }
    wasShown.current = showPane;
  }, [showPane]);

  return (
    <div className={cn("relative", showPane && "min-h-[calc(100dvh-var(--bar-h))]")}>
      {/* The list's right margin and the pane's width and bleed come from globals.css (.list-pane, [data-split-pane]). */}
      <div ref={listRef} className="list-pane" data-pane-shown={showPane ? "" : undefined}>
        {list}
      </div>
      {showPane && (
        <aside
          ref={asideRef}
          data-split-pane=""
          tabIndex={-1}
          aria-label={paneLabel}
          className="absolute inset-y-0 right-0 z-[6] w-full focus:outline-none md:w-[min(58%,620px)]"
        >
          <div className="sticky top-[var(--bar-h)] flex h-[calc(100dvh-var(--bar-h))] animate-pane-in flex-col border-l border-border bg-pane max-md:border-l-0">
            {pane}
          </div>
        </aside>
      )}
    </div>
  );
}
