"use client";

import { useEffect, useState, useCallback } from "react";
import { Link2, Plus, Trash2, Eye, Copy, CheckCircle2, AlertCircle, ChevronDown, ChevronUp } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDate } from "@/lib/utils";
import { useCompany } from "@/context/company-context";
import { useFlashMessage } from "@/lib/use-flash-message";
import { PageSkeleton } from "@/components/ui/skeleton";
import { EXPIRY_OPTIONS } from "@/lib/expiry-options";
import { V2_FORM_BLOCK, V2_HEADING, V2_UNBOX } from "@/lib/founder-look";


interface PublishedUpdate {
  id: string;
  title: string;
  period: string;
  sentAt: string | null;
  status: string;
  company: { id: string; name: string };
}

interface LinkItem {
  id: string;
  token: string;
  label: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  expiresAt: string | null;
  createdAt: string;
  companies: { company: { id: string; name: string } }[];
  _count: { views: number };
}

interface ViewLog {
  id: string;
  email: string;
  viewedAt: string;
}

function expiryLabel(expiresAt: string | null): string {
  if (!expiresAt) return "Never expires";
  const d = new Date(expiresAt);
  if (d < new Date()) return "Expired";
  return `Expires ${formatDate(expiresAt)}`;
}

function shareUrl(token: string): string {
  return `${window.location.origin}/share/${token}`;
}

export default function FounderLinksPage() {
  const { selectedCompany, loading: companyLoading, canWrite } = useCompany();
  const [links, setLinks] = useState<LinkItem[]>([]);
  const [publishedUpdates, setPublishedUpdates] = useState<PublishedUpdate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [, setMessage] = useFlashMessage();

  const [showForm, setShowForm] = useState(false);
  const [label, setLabel] = useState("");
  const [expiryDays, setExpiryDays] = useState<number | null>(30);
  const [selectedUpdateIds, setSelectedUpdateIds] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);

  const [expandedViews, setExpandedViews] = useState<string | null>(null);
  const [viewLogs, setViewLogs] = useState<Record<string, ViewLog[]>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    if (companyLoading) return;
    try {
      // B-262: a user with no company at all gets the normal empty state, not a skeleton forever
      // (same as /team).
      if (!selectedCompany) {
        setLoading(false);
        return;
      }

      const linksRes = await fetch("/api/links");
      if (!linksRes.ok) throw new Error("Failed to load links");
      const linksData = await linksRes.json();
      setLinks(linksData);

      // Fetch published updates for the selected company only
      const updates: (PublishedUpdate & { status: string })[] = await fetch(
        `/api/companies/${selectedCompany.id}/updates`
      )
        .then((r) => (r.ok ? r.json() : []))
        .then((data) => data.data ?? data ?? []);

      setPublishedUpdates(
        updates
          .filter((u) => u.status === "SENT")
          .map((u) => ({ ...u, company: { id: selectedCompany.id, name: selectedCompany.name } }))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, [companyLoading, selectedCompany]);

  // loadData is rebuilt when the company context settles, so this runs once
  // the company is known (fresh load/refresh), not just on sidebar navigation.
  useEffect(() => { loadData(); }, [loadData]);

  function toggleUpdate(id: string) {
    setSelectedUpdateIds((prev) =>
      prev.includes(id) ? prev.filter((u) => u !== id) : [...prev, id]
    );
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (selectedUpdateIds.length === 0) {
      setMessage({ type: "error", text: "Select at least one update." });
      return;
    }

    setCreating(true);
    setMessage(null);
    try {
      const expiresAt = expiryDays
        ? new Date(Date.now() + expiryDays * 86400000).toISOString()
        : null;

      const res = await fetch("/api/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: label.trim() || null,
          updateIds: selectedUpdateIds,
          expiresAt,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error ?? "Failed to create link");
      }

      setLabel("");
      setExpiryDays(30);
      setSelectedUpdateIds([]);
      setShowForm(false);
      setMessage({ type: "success", text: "Investor link created." });
      await loadData();
    } catch (err) {
      setMessage({ type: "error", text: err instanceof Error ? err.message : "Failed to create" });
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(id: string) {
    setDeleting(true);
    try {
      const res = await fetch(`/api/links/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete");
      setConfirmDeleteId(null);
      setLinks((prev) => prev.filter((l) => l.id !== id));
      setMessage({ type: "success", text: "Link revoked." });
    } catch {
      setMessage({ type: "error", text: "Failed to revoke link." });
    } finally {
      setDeleting(false);
    }
  }

  async function loadViews(linkId: string) {
    if (expandedViews === linkId) { setExpandedViews(null); return; }
    try {
      const res = await fetch(`/api/links/${linkId}`);
      if (!res.ok) throw new Error();
      const data = await res.json();
      setViewLogs((prev) => ({ ...prev, [linkId]: data.views ?? [] }));
      setExpandedViews(linkId);
    } catch {
      setMessage({ type: "error", text: "Failed to load view log." });
    }
  }

  function copyLink(token: string, id: string) {
    navigator.clipboard.writeText(shareUrl(token));
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  }

  if (loading) {
    return (
      <AppShell>
        <PageSkeleton />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <PageHeader
        title="Investor Links"
        description="Generate read-only shareable links for your investors."
        action={
          canWrite ? (
            <Button onClick={() => setShowForm((v) => !v)}>
              <Plus className="mr-2 h-4 w-4" />
              New Link
            </Button>
          ) : undefined
        }
      />


      {error && (
        <div className="mb-6 flex items-center gap-2 rounded-md bg-tone-clay px-4 py-3 text-sm text-tone-clay-ink">
          <AlertCircle className="h-4 w-4" />{error}
        </div>
      )}

      {/* Create form */}
      {/* New look: the create form sits on the page above a hairline; each link is a hairline row
          rather than a card. */}
      {showForm && (
        <Card className={`mb-6 ${V2_FORM_BLOCK} v2:mb-8`}>
          <CardHeader className="v2:mb-3"><CardTitle className={`text-base ${V2_HEADING}`}>New Investor Link</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="space-y-4">
              <Input
                id="label"
                label="Label (optional)"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Q1 2025 LP Update"
              />

              <div className="space-y-2">
                <label className="label">Updates to include</label>
                {publishedUpdates.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No published updates yet.</p>
                ) : (
                  <div className="max-h-64 overflow-y-auto rounded-md border divide-y">
                    {publishedUpdates.map((u) => (
                      <label
                        key={u.id}
                        className={`flex items-center gap-3 px-3 py-2.5 cursor-pointer v2:min-h-11 v2:py-2 hover:bg-muted/30 transition-colors ${
                          selectedUpdateIds.includes(u.id) ? "bg-primary/5" : ""
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={selectedUpdateIds.includes(u.id)}
                          onChange={() => toggleUpdate(u.id)}
                          className="h-4 w-4 rounded border-border accent-primary"
                        />
                        <div className="flex-1 min-w-0">
                          <span className="text-sm font-medium">{u.title}</span>
                          <span className="ml-2 text-xs text-muted-foreground">{u.period}</span>
                        </div>
                        {u.sentAt && (
                          <span className="text-xs text-muted-foreground shrink-0">
                            {new Date(u.sentAt).toLocaleDateString()}
                          </span>
                        )}
                      </label>
                    ))}
                  </div>
                )}
                {selectedUpdateIds.length > 0 && (
                  <p className="text-xs text-muted-foreground">{selectedUpdateIds.length} update{selectedUpdateIds.length !== 1 ? "s" : ""} selected</p>
                )}
              </div>

              <div className="space-y-1">
                <label className="label">Link Expiry</label>
                <div className="flex flex-wrap gap-2">
                  {EXPIRY_OPTIONS.map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setExpiryDays(opt.days)}
                      className={`rounded-md border px-3 py-1.5 text-sm font-medium transition-colors v2:h-8 v2:rounded-ctl v2:py-0 v2:text-row max-md:v2:h-11 ${
                        expiryDays === opt.days
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-muted-foreground hover:border-primary hover:text-foreground"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex gap-2">
                <Button type="submit" size="sm" disabled={creating || selectedUpdateIds.length === 0}>
                  {creating ? "Creating..." : "Create Link"}
                </Button>
                <Button type="button" variant="secondary" size="sm" onClick={() => { setShowForm(false); setSelectedUpdateIds([]); }}>
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {links.length === 0 ? (
        <EmptyState eyebrow="Investor Links"
          icon={<Link2 className="h-10 w-10" />}
          title="No investor links yet"
          description={
            canWrite
              ? "Create a shareable link to give investors read-only access to your updates and metrics."
              : "Your team role is view only, so you can't create investor links."
          }
          action={canWrite ? <Button size="sm" onClick={() => setShowForm(true)}><Plus className="mr-2 h-4 w-4" />New Link</Button> : undefined}
        />
      ) : (
        <div className="space-y-4 v2:space-y-0 v2:divide-y v2:divide-row-divider v2:border-y v2:border-row-divider">
          {links.map((link) => {
            const expired = link.expiresAt ? new Date(link.expiresAt) < new Date() : false;
            return (
              <Card key={link.id} className={`${expired ? "opacity-60" : ""} ${V2_UNBOX}`}>
                <CardContent className="py-4 v2:py-3">
                  <div className="flex flex-wrap items-start gap-4 v2:items-center v2:gap-x-6 v2:gap-y-2">
                    <div className="min-w-48 flex-1 space-y-1.5 v2:space-y-0.5">
                      <div className="flex items-center gap-2">
                        <Link2 className="h-4 w-4 shrink-0 text-muted-foreground v2:hidden" />
                        <p className="font-medium v2:text-row">{link.label || "Untitled link"}</p>
                        {expired && <Badge variant="neutral">Expired</Badge>}
                      </div>
                      <p className="text-xs text-muted-foreground v2:text-meta">
                        {expiryLabel(link.expiresAt)}
                        {" · "}
                        Created {formatDate(link.createdAt)}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Button variant="secondary" size="sm" onClick={() => loadViews(link.id)}>
                        <Eye className="mr-1.5 h-3.5 w-3.5" />
                        {link._count.views} {link._count.views === 1 ? "view" : "views"}
                        {expandedViews === link.id ? <ChevronUp className="ml-1 h-3.5 w-3.5" /> : <ChevronDown className="ml-1 h-3.5 w-3.5" />}
                      </Button>

                      <Button variant="secondary" size="sm" onClick={() => copyLink(link.token, link.id)}>
                        {copiedId === link.id ? (
                          <><CheckCircle2 className="mr-1.5 h-3.5 w-3.5 text-tone-sage-ink" />Copied</>
                        ) : (
                          <><Copy className="mr-1.5 h-3.5 w-3.5" />Copy Link</>
                        )}
                      </Button>

                      {confirmDeleteId === link.id ? (
                        <>
                          <span className="text-sm text-muted-foreground">Revoke?</span>
                          <Button variant="destructive" size="sm" disabled={deleting} onClick={() => handleDelete(link.id)}>
                            {deleting ? "..." : "Confirm"}
                          </Button>
                          <Button variant="secondary" size="sm" onClick={() => setConfirmDeleteId(null)}>Cancel</Button>
                        </>
                      ) : (
                        <Button variant="ghost" size="sm" aria-label="Revoke link" className="max-md:v2:w-11 max-md:v2:px-0" onClick={() => setConfirmDeleteId(link.id)}>
                          <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* View log */}
                  {expandedViews === link.id && (
                    <div className="mt-4 rounded-md border bg-muted/30 p-3 v2:mt-3 v2:rounded-lg v2:border-0 v2:bg-muted v2:px-4">
                      {!viewLogs[link.id] || viewLogs[link.id].length === 0 ? (
                        <p className="text-xs text-muted-foreground">No views yet.</p>
                      ) : (
                        <div className="space-y-1.5">
                          <p className="text-xs font-medium text-muted-foreground">View history</p>
                          {viewLogs[link.id].map((v) => (
                            <div key={v.id} className="flex items-center justify-between text-xs">
                              <span className="font-medium">{v.email}</span>
                              <span className="text-muted-foreground">
                                {new Date(v.viewedAt).toLocaleString()}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
