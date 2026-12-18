"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { ArrowLeft, X } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RichEditor } from "@/components/ui/rich-editor";
import { Badge } from "@/components/ui/badge";
import { formatDate, formatFigureDate, formatPeriod } from "@/lib/utils";
import { ORG_NAME } from "@/lib/org";
import { ComposerTopBar } from "@/components/composer/composer-top-bar";
import { ComposerTitleField } from "@/components/composer/composer-title-field";
import { ComposerDisclosure } from "@/components/composer/composer-disclosure";
import { useDraftAutosave } from "@/hooks/use-draft-autosave";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useFlashMessage } from "@/lib/use-flash-message";
import { PageSkeleton } from "@/components/ui/skeleton";
import { canEditUpdate, buildEditMetricValues, editSlots } from "@/lib/update-edit-rules";
import { periodFigureDate } from "@/lib/update-metric-entries";
import { UpdateRecord } from "@/components/admin/updates/update-record";
import { TextFiguresPanel } from "@/components/updates/text-figures-panel";
import { UpdateHistoryDialog } from "@/components/admin/updates/update-history-dialog";
import { useCompany } from "@/context/company-context";
import { canWriteCompany } from "@/lib/company-roles";

interface MetricDefinition {
  id: string;
  name: string;
  unit: string | null;
}

interface UpdateDetail {
  id: string;
  title: string;
  period: string;
  status: "DRAFT" | "SENT";
  body: string;
  sentAt: string | null;
  scheduledFor: string | null;
  createdAt: string;
  updatedAt: string;
  companyId: string;
  // Already returned by GET /api/updates/[id]; used by the details panel.
  company?: { id: string; name: string } | null;
  // Part 45 (WS151): email-filed updates. sourceRef is sent to admins only.
  source?: "FOUNDER" | "EMAIL_VIA_MARGE";
  sourceRef?: { permalink?: string } | null;
  createdBy?: { id: string; name: string | null; roles?: string[] } | null;
  // Part 47 (WS186.5): the figures list may be offered (switch on, key set, allowed for this person).
  figuresAvailable?: boolean;
  metricValues?: {
    id: string;
    value: number;
    date: string;
    via?: string | null;
    origin?: string | null;
    quote?: string | null;
    metricDefinition: {
      id: string;
      name: string;
      unit: string | null;
    };
  }[];
  documents?: {
    id: string;
    name: string;
    mimeType: string | null;
    size: number | null;
    docType: string | null;
  }[];
  comments?: {
    id: string;
    body: string;
    createdAt: string;
    author: {
      id: string;
      name: string | null;
      email: string;
      roles: string[];
    };
  }[];
}

export default function UpdateDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { data: session } = useSession();
  const { companies } = useCompany();
  const updateId = params.id as string;

  const [update, setUpdate] = useState<UpdateDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [saving, setSaving] = useState(false);
  const [, setMessage] = useFlashMessage();
  const [deleting, setDeleting] = useState(false);
  const [showSchedule, setShowSchedule] = useState(false);
  const [scheduleDate, setScheduleDate] = useState("");
  const [scheduling, setScheduling] = useState(false);
  // Part 49 (WS194): the admin-only edit history dialog.
  const [showHistory, setShowHistory] = useState(false);

  // Edit mode state
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editPeriod, setEditPeriod] = useState("");
  const [editBody, setEditBody] = useState("");
  // Box values keyed by edit slot (B-366: one box per stored figure, so two figures for one metric both
  // survive a save; each keeps its stored date). See editSlots in update-edit-rules.ts.
  const [editMetrics, setEditMetrics] = useState<Record<string, string>>({});
  const [metricDefs, setMetricDefs] = useState<MetricDefinition[]>([]);
  const [editDirty, setEditDirty] = useState(false);

  // Autosave (Part 8, Q16 = B) — existing drafts only, suppressed while a
  // manual save/publish/schedule is already in flight.
  const autosave = useDraftAutosave({
    enabled: editing,
    dirty: editDirty,
    suppressed: saving || sending || scheduling || confirmPublish,
    onSave: () => handleSaveEdit({ silent: true }),
  });

  function handleEditTitleChange(v: string) {
    setEditTitle(v);
    setEditDirty(true);
  }
  function handleEditPeriodChange(v: string) {
    setEditPeriod(v);
    setEditDirty(true);
  }
  function handleEditBodyChange(v: string) {
    setEditBody(v);
    setEditDirty(true);
  }
  function handleEditMetricChange(slotKey: string, value: string) {
    setEditMetrics((prev) => ({ ...prev, [slotKey]: value }));
    setEditDirty(true);
  }

  // Comment form
  const [newComment, setNewComment] = useState("");
  const [postingComment, setPostingComment] = useState(false);

  // Part 47 (WS187.3): the figures list. `run` remounts the panel for each new read.
  const [figuresPanel, setFiguresPanel] = useState<{ auto: boolean; run: number } | null>(null);
  const figuresParamChecked = useRef(false);

  useEffect(() => {
    loadUpdate().then((u) => {
      // ?figures=1 (set by the composers after Publish) opens the list once; the parameter is removed so a
      // reload doesn't read, and pay, again.
      if (figuresParamChecked.current) return;
      figuresParamChecked.current = true;
      if (new URLSearchParams(window.location.search).get("figures") !== "1") return;
      router.replace(`/updates/${updateId}`);
      if (u?.figuresAvailable) openFigures(true, u.companyId);
    });
  }, [updateId]);

  async function loadUpdate(): Promise<UpdateDetail | null> {
    try {
      const res = await fetch(`/api/updates/${updateId}`);
      if (!res.ok) throw new Error("Failed to load update");
      const data = await res.json();
      const u = data.data ?? data;
      setUpdate(u);
      return u;
    } catch {
      setMessage({ type: "error", text: "Failed to load update." });
      return null;
    } finally {
      setLoading(false);
    }
  }

  async function loadMetricDefs(companyId: string) {
    if (metricDefs.length > 0) return;
    const res = await fetch(`/api/companies/${companyId}/metrics`).catch(() => null);
    if (res?.ok) {
      const data = await res.json();
      setMetricDefs(data.data ?? data ?? []);
    }
  }

  function openFigures(auto: boolean, companyId: string) {
    setFiguresPanel((prev) => ({ auto, run: (prev?.run ?? 0) + 1 }));
    void loadMetricDefs(companyId);
  }
  function closeFigures() {
    setFiguresPanel(null);
  }

  async function enterEditMode() {
    if (!update) return;
    setFiguresPanel(null); // leaving the page view; coming back must not read (and pay) again
    setEditTitle(update.title);
    setEditPeriod(update.period);
    setEditBody(update.body ?? "");

    // Pre-fill one box per stored figure (keyed by the figure, not the metric: F210)
    const existing: Record<string, string> = {};
    update.metricValues?.forEach((mv) => {
      existing[`v:${mv.id}`] = String(mv.value);
    });
    setEditMetrics(existing);

    // Load all metric definitions for this company
    if (update.companyId && metricDefs.length === 0) {
      const res = await fetch(`/api/companies/${update.companyId}/metrics`);
      if (res.ok) {
        const data = await res.json();
        setMetricDefs(data.data ?? data ?? []);
      }
    }

    setEditDirty(false);
    setEditing(true);
  }

  function cancelEdit() {
    setEditing(false);
    setEditDirty(false);
    setMessage(null);
  }

  const confirm = useConfirm();
  const isAdminUser = Boolean(session?.user?.roles?.includes("ADMIN"));
  // This route is shared by founders and admins and sits outside /admin. An admin's shell is told to use
  // the admin surface; a founder keeps the founder surface (LPs have no session and never reach it).
  const shellSurface = isAdminUser ? ("admin" as const) : undefined;
  // Part 45 (Q142 A): admins can remove an update filed from email.
  async function handleRemoveFiled() {
    if (!update) return;
    const ok = await confirm({
      title: `Remove the ${formatPeriod(update.period)} update`,
      description:
        "This removes the update and the figures filed with it. It cannot be undone. You can ask Marge to file it again.",
      confirmLabel: "Remove update",
    });
    if (!ok) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/updates/${update.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || "Failed to remove update.");
      }
      router.push(`/admin/companies/${update.companyId}`);
    } catch (err) {
      setMessage({ type: "error", text: err instanceof Error ? err.message : "Failed to remove update." });
      setDeleting(false);
    }
  }
  async function handleDeleteDraft() {
    if (!update) return;
    // Unlike the list page's one-click delete, the draft's content is on
    // screen here — confirm before destroying visible work.
    if (!(await confirm({ title: "Delete this draft", description: "This cannot be undone.", confirmLabel: "Delete draft" }))) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/updates/${update.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || "Failed to delete draft.");
      }
      router.push("/updates");
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to delete draft.",
      });
      setDeleting(false);
    }
  }

  async function handleSaveEdit(opts: { silent?: boolean } = {}) {
    const silent = opts.silent ?? false;
    if (!update) return;
    if (!editTitle.trim() || !editPeriod.trim()) {
      if (!silent) setMessage({ type: "error", text: "Title and period are required." });
      throw new Error("Title and period are required.");
    }

    if (!silent) {
      setSaving(true);
      setMessage(null);
    }

    try {
      // A new box is dated from the period being saved (F209); stored figures keep their dates.
      const metricValues = buildEditMetricValues(
        editSlots(update.metricValues ?? [], metricDefs),
        editMetrics,
        periodFigureDate(editPeriod.trim(), new Date())
      );

      const res = await fetch(`/api/updates/${updateId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle.trim(),
          period: editPeriod.trim(),
          body: editBody,
          metricValues,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.error ?? "Failed to save");
      }

      setEditDirty(false);
      if (!silent) {
        setEditing(false);
        setMessage({ type: "success", text: "Update saved." });
        await loadUpdate();
      }
    } catch (err) {
      if (!silent) {
        setMessage({
          type: "error",
          text: err instanceof Error ? err.message : "Failed to save.",
        });
      }
      throw err;
    } finally {
      if (!silent) setSaving(false);
    }
  }

  async function handleSendToDFS() {
    setSending(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/updates/${updateId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "SENT" }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.error ?? "Failed to send update");
      }
      setMessage({ type: "success", text: `Update published. The ${ORG_NAME} team has been notified.` });
      setConfirmPublish(false);
      const u = await loadUpdate();
      if (u?.status === "SENT" && u.figuresAvailable) openFigures(true, u.companyId);
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to send update.",
      });
    } finally {
      setSending(false);
    }
  }

  async function handleSchedule() {
    if (!scheduleDate) return;
    setScheduling(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/updates/${updateId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scheduledFor: new Date(`${scheduleDate}T00:00:00Z`).toISOString() }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.error ?? "Failed to schedule update");
      }
      setMessage({ type: "success", text: "Draft scheduled." });
      setShowSchedule(false);
      setScheduleDate("");
      await loadUpdate();
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to schedule update.",
      });
    } finally {
      setScheduling(false);
    }
  }

  async function handleCancelSchedule() {
    setScheduling(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/updates/${updateId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scheduledFor: null }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.error ?? "Failed to cancel schedule");
      }
      setMessage({ type: "success", text: "Schedule canceled." });
      await loadUpdate();
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to cancel schedule.",
      });
    } finally {
      setScheduling(false);
    }
  }

  async function handleAddComment(e: React.FormEvent) {
    e.preventDefault();
    if (!newComment.trim()) return;
    setPostingComment(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/updates/${updateId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: newComment.trim() }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.error ?? "Failed to add comment");
      }
      setNewComment("");
      await loadUpdate();
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to add comment.",
      });
    } finally {
      setPostingComment(false);
    }
  }

  async function handleDownloadDoc(docId: string, docName: string) {
    try {
      const res = await fetch(`/api/documents/${docId}`);
      if (!res.ok) throw new Error("Failed to get download link");
      const data = await res.json();
      const a = document.createElement("a");
      a.href = data.downloadUrl;
      a.download = docName;
      a.click();
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Download failed.",
      });
    }
  }

  if (loading) {
    return (
      <AppShell surface={shellSurface}>
        <PageSkeleton />
      </AppShell>
    );
  }

  const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;
  const sentAgeMs = update?.sentAt ? Date.now() - new Date(update.sentAt).getTime() : Infinity;
  // Admin + Marge-filed: no time limit, so no "hours left" hint.
  const isEditablePublished =
    update?.status === "SENT" &&
    sentAgeMs < THREE_DAYS_MS &&
    !(isAdminUser && update.source === "EMAIL_VIA_MARGE");
  // Read-only team role (VIEWER) on this update's company: hide the write controls (the server refuses them).
  const teamRole = update ? companies.find((c) => c.id === update.companyId)?.membershipRole : undefined;
  const readOnly = !isAdminUser && !!teamRole && !canWriteCompany(teamRole);
  const canEdit = update && !readOnly ? canEditUpdate(update, isAdminUser) : false;
  // Hours remaining to edit a published update (shown as a hint)
  const editHoursLeft = isEditablePublished
    ? Math.max(0, Math.ceil((THREE_DAYS_MS - sentAgeMs) / (60 * 60 * 1000)))
    : 0;

  if (!update) {
    return (
      <AppShell surface={shellSurface}>
        <PageHeader title="Update Not Found" />
        <p className="text-sm text-muted-foreground">
          This update could not be found or you don&apos;t have access.
        </p>
        <Button variant="secondary" className="mt-4" onClick={() => router.push("/updates")}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Updates
        </Button>
      </AppShell>
    );
  }

  if (!editing) {
    const notices = (
      <>
        {update.status === "DRAFT" && update.scheduledFor && (
          <p className="text-sm text-muted-foreground">Scheduled to publish on {formatDate(update.scheduledFor)}.</p>
        )}
        {update.status === "DRAFT" && confirmPublish && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-foreground">Publish and notify the {ORG_NAME} team?</span>
            <Button variant="secondary" size="sm" disabled={sending} onClick={() => setConfirmPublish(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={sending} onClick={handleSendToDFS}>
              {sending ? "Publishing..." : "Confirm Publish"}
            </Button>
          </div>
        )}
        {update.status === "DRAFT" && !update.scheduledFor && showSchedule && (
          <div className="flex flex-wrap items-end gap-3">
            <Input
              id="schedule-date"
              label="Publish date"
              type="date"
              min={new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)}
              value={scheduleDate}
              onChange={(e) => setScheduleDate(e.target.value)}
            />
            <Button variant="secondary" size="sm" disabled={!scheduleDate || scheduling} onClick={handleSchedule}>
              {scheduling ? "Scheduling..." : "Schedule"}
            </Button>
            <p className="w-full text-xs text-muted-foreground">
              Publishes on the morning of the selected date (UTC). You can keep editing until then.
            </p>
          </div>
        )}
        {figuresPanel && (
          <TextFiguresPanel
            key={figuresPanel.run}
            updateId={update.id}
            companyMetrics={metricDefs}
            isAdmin={isAdminUser}
            auto={figuresPanel.auto}
            onRecorded={() => void loadUpdate()}
            onClose={closeFigures}
          />
        )}
      </>
    );
    const hasNotices =
      Boolean(figuresPanel) || (update.status === "DRAFT" && (Boolean(update.scheduledFor) || confirmPublish || showSchedule));
    const comments = (
      <section aria-labelledby="up-comments">
        <h2 id="up-comments" className="mb-2 font-sans text-base font-semibold text-foreground">
          Comments
        </h2>
        {update.comments && update.comments.length > 0 ? (
          <ul className="mb-4">
            {update.comments.map((comment) => (
              <li key={comment.id} className="border-b border-border py-3 last:border-0">
                <div className="mb-1 flex items-center gap-2">
                  <span className="text-row font-medium">{comment.author.name ?? comment.author.email}</span>
                  {comment.author.roles.includes("ADMIN") && <Badge variant="info">{ORG_NAME}</Badge>}
                  <span className="text-meta text-muted-foreground">{formatDate(comment.createdAt)}</span>
                </div>
                <p className="whitespace-pre-wrap text-row">{comment.body}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mb-4 text-row text-muted-foreground">No comments yet.</p>
        )}
        {!readOnly && (
        <form onSubmit={handleAddComment}>
          <Textarea
            id="newComment"
            label="Add a Comment"
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
            placeholder="Write your comment..."
            rows={3}
          />
          <div className="mt-3 flex justify-end">
            <Button type="submit" size="sm" disabled={postingComment || !newComment.trim()}>
              {postingComment ? "Posting..." : "Post Comment"}
            </Button>
          </div>
        </form>
        )}
      </section>
    );
    return (
      <AppShell width="detail" surface={shellSurface}>
        <UpdateRecord
          update={update}
          isAdmin={isAdminUser}
          canEdit={canEdit}
          readOnly={readOnly}
          deleting={deleting}
          sending={sending}
          onEdit={enterEditMode}
          onPublish={() => setConfirmPublish(true)}
          onToggleSchedule={() => setShowSchedule((v) => !v)}
          onCancelSchedule={handleCancelSchedule}
          onRemoveFiled={handleRemoveFiled}
          onDeleteDraft={handleDeleteDraft}
          onDownloadDoc={handleDownloadDoc}
          notices={hasNotices ? notices : null}
          comments={comments}
          onFindFigures={isAdminUser && update.figuresAvailable ? () => openFigures(false, update.companyId) : undefined}
          onShowHistory={isAdminUser && update.status === "SENT" ? () => setShowHistory(true) : undefined}
        />
        {showHistory && (
          <UpdateHistoryDialog updateId={update.id} title={update.title} onClose={() => setShowHistory(false)} />
        )}
      </AppShell>
    );
  }

  return (
    <AppShell surface={shellSurface}>
      {/* Edit mode: the composer top bar replaces the page header (Part 8, WS20.4). */}
        <div>
          <ComposerTopBar
            draftLabel={
              isEditablePublished
                ? `Editing published · ${editHoursLeft}h left`
                : update.status === "SENT"
                  ? "Editing published"
                  : "Draft"
            }
            saveStateLabel={autosave.label}
            secondaryActions={
              <Button variant="secondary" size="sm" onClick={cancelEdit} disabled={saving}>
                <X className="mr-2 h-4 w-4" />
                Cancel
              </Button>
            }
            publishLabel={saving ? "Saving..." : "Save Changes"}
            onPublishClick={() => handleSaveEdit()}
            publishDisabled={!editTitle.trim() || !editPeriod.trim()}
            publishing={saving}
          />

          <div className="mx-auto max-w-3xl">
            <ComposerTitleField
              title={editTitle}
              onTitleChange={handleEditTitleChange}
              period={editPeriod}
              onPeriodChange={handleEditPeriodChange}
            />

            <RichEditor
              variant="chromeless"
              value={editBody}
              onChange={handleEditBodyChange}
              placeholder="Tell your investors what happened…"
              companyId={update.companyId}
            />

            {metricDefs.length > 0 && (
              <ComposerDisclosure label="Details — metrics & attachments" defaultOpen>
                <div>
                  <p className="mb-3 text-sm font-medium">Metric Values</p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {(() => {
                      // B-366 (F210): one box per stored figure. A metric with more than one figure on this
                      // update labels each box with its date so they can be told apart.
                      const slots = editSlots(update.metricValues ?? [], metricDefs);
                      const defById = new Map<string, MetricDefinition>(metricDefs.map((d) => [d.id, d]));
                      update.metricValues?.forEach((mv) => {
                        if (!defById.has(mv.metricDefinition.id)) defById.set(mv.metricDefinition.id, mv.metricDefinition);
                      });
                      const perDef = new Map<string, number>();
                      slots.forEach((s) => perDef.set(s.metricDefinitionId, (perDef.get(s.metricDefinitionId) ?? 0) + 1));
                      return slots.map((s) => {
                        const m = defById.get(s.metricDefinitionId);
                        const base = m ? `${m.name}${m.unit ? ` (${m.unit})` : ""}` : "Metric";
                        const label = s.date && (perDef.get(s.metricDefinitionId) ?? 0) > 1 ? `${base} · ${formatFigureDate(s.date)}` : base;
                        return (
                          <Input
                            key={s.key}
                            id={`edit-metric-${s.key.replace(":", "-")}`}
                            label={label}
                            type="number"
                            step="any"
                            value={editMetrics[s.key] ?? ""}
                            onChange={(e) => handleEditMetricChange(s.key, e.target.value)}
                            placeholder="Enter value"
                          />
                        );
                      });
                    })()}
                  </div>
                </div>
              </ComposerDisclosure>
            )}
          </div>
        </div>
    </AppShell>
  );
}
