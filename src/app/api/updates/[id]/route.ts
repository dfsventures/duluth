export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireCompanyAccess, requireCompanyWriteAccess } from "@/lib/auth-guard";
import { publishUpdate } from "@/lib/publish-update";
import { canEditUpdate, carryProvenance, figureChanges } from "@/lib/update-edit-rules";
import { metricEntriesError } from "@/lib/update-metric-entries";
import { logAdminAction } from "@/lib/audit";
import { removeEmailUpdate } from "@/lib/founder-update-actions";
import { UPDATE_SOURCE_EMAIL } from "@/lib/marge-tools/portco-contract";
import { textFiguresAvailable } from "@/lib/text-figure-actions";
import { figureSnapshot, revisionDraft, type RevisionDraft } from "@/lib/update-revisions";

// Part 49 (WS192): what an edit history row compares, read before and after a save of a published update.
const REVISION_SELECT = {
  title: true,
  period: true,
  body: true,
  metricValues: {
    select: {
      metricDefinitionId: true,
      value: true,
      date: true,
      via: true,
      origin: true,
      metricDefinition: { select: { name: true, unit: true } },
    },
  },
} as const;

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const existing = await db.update.findUnique({
      where: { id },
      select: { companyId: true, status: true, source: true },
    });

    if (!existing) {
      return NextResponse.json({ error: "Update not found" }, { status: 404 });
    }

    const { user, error } = await requireCompanyWriteAccess(existing.companyId);
    if (error) return error;

    // Part 45 (Q142 A): an admin may remove an update Marge filed from email,
    // with the figures filed alongside it. Every other case is unchanged.
    if (
      existing.status === "SENT" &&
      existing.source === UPDATE_SOURCE_EMAIL &&
      user!.roles.includes("ADMIN")
    ) {
      const removed = await removeEmailUpdate(user!, id);
      if (!removed.ok) {
        return NextResponse.json({ error: removed.error }, { status: removed.status });
      }
      return new NextResponse(null, { status: 204 });
    }

    if (existing.status === "SENT") {
      return NextResponse.json({ error: "Published updates cannot be deleted" }, { status: 403 });
    }

    await db.update.delete({ where: { id } });
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    console.error("DELETE /api/updates/[id] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    // First fetch the update to get companyId for access check
    const update = await db.update.findUnique({
      where: { id },
      select: { companyId: true },
    });

    if (!update) {
      return NextResponse.json({ error: "Update not found" }, { status: 404 });
    }

    const { user, error } = await requireCompanyAccess(update.companyId);
    if (error) return error;

    const isAdmin = user!.roles.includes("ADMIN");

    const fullUpdate = await db.update.findUnique({
      where: { id },
      include: {
        company: {
          select: {
            id: true,
            name: true,
            logo: true,
            sector: true,
          },
        },
        comments: {
          orderBy: { createdAt: "asc" },
          include: {
            author: {
              select: {
                id: true,
                name: true,
                email: true,
                roles: true,
                image: true,
              },
            },
          },
        },
        documents: {
          where: isAdmin ? {} : { isInternal: false },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            name: true,
            mimeType: true,
            size: true,
            isInternal: true,
            docType: true,
            createdAt: true,
          },
        },
        metricValues: {
          include: {
            metricDefinition: true,
          },
        },
        createdBy: {
          select: {
            id: true,
            name: true,
            email: true,
            roles: true, // B-366 (F211): the page's Source line tells an admin-written update apart
          },
        },
      },
    });

    // Part 47 (WS186.5): whether the page may offer the figures list (no model call).
    const figuresAvailable = fullUpdate ? textFiguresAvailable(user!, fullUpdate) : false;

    // Part 45 (WS151): where an email-filed update came from (Slack link, sender
    // domain) and the founder's quoted words are for admins only.
    if (fullUpdate && !isAdmin) {
      const { sourceRef: _sourceRef, filedAt: _filedAt, ...rest } = fullUpdate;
      void _sourceRef;
      void _filedAt;
      return NextResponse.json({
        ...rest,
        figuresAvailable,
        metricValues: rest.metricValues.map((mv) => {
          const { quote: _quote, enteredById: _enteredById, ...mvRest } = mv;
          void _quote;
          void _enteredById;
          return mvRest;
        }),
      });
    }

    return NextResponse.json(fullUpdate ? { ...fullUpdate, figuresAvailable } : fullUpdate);
  } catch (err) {
    console.error("GET /api/updates/[id] error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const existing = await db.update.findUnique({
      where: { id },
      select: {
        companyId: true, status: true, sentAt: true, source: true, scheduledFor: true,
        title: true, period: true, body: true, // Part 49 (F227): to log only the fields that really changed
      },
    });

    if (!existing) {
      return NextResponse.json({ error: "Update not found" }, { status: 404 });
    }

    const { user, error } = await requireCompanyWriteAccess(existing.companyId);
    if (error) return error;

    // Published updates are editable for 3 days after sentAt; admins may edit
    // an update Marge filed from email at any time (Marge backdates sentAt).
    if (existing.status === "SENT" && !canEditUpdate(existing, user!.roles.includes("ADMIN"))) {
      return NextResponse.json(
        { error: "Published updates can only be edited within 3 days of publishing." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const data: Record<string, unknown> = {};

    const justPublished = body.status === "SENT" && existing.status !== "SENT";

    if (body.title !== undefined) data.title = body.title;
    if (body.period !== undefined) data.period = body.period;
    if (body.body !== undefined) data.body = body.body;
    if (body.status !== undefined) {
      if (!["DRAFT", "SENT"].includes(body.status)) {
        return NextResponse.json({ error: "Invalid status" }, { status: 400 });
      }
      // Only admins can move a published update back to draft.
      if (body.status === "DRAFT" && existing.status === "SENT" && !user!.roles.includes("ADMIN")) {
        return NextResponse.json(
          { error: "Published updates can't be moved back to draft." },
          { status: 403 }
        );
      }
      // When justPublished, publishUpdate() below sets status/sentAt (and
      // clears scheduledFor) as part of the shared publish path — don't
      // duplicate that write here.
      if (!justPublished) {
        data.status = body.status;
      }
    }

    if (body.scheduledFor !== undefined) {
      // Only drafts can be scheduled — publishing now supersedes any schedule.
      if (existing.status === "SENT" || body.status === "SENT") {
        return NextResponse.json({ error: "Only drafts can be scheduled" }, { status: 400 });
      }
      if (body.scheduledFor === null) {
        data.scheduledFor = null;
      } else {
        const parsed = new Date(body.scheduledFor);
        if (isNaN(parsed.getTime())) {
          return NextResponse.json({ error: "Invalid scheduled date" }, { status: 400 });
        }
        if (parsed.getTime() <= Date.now()) {
          return NextResponse.json({ error: "Scheduled date must be in the future" }, { status: 400 });
        }
        data.scheduledFor = parsed;
      }
    }

    if (Object.keys(data).length === 0 && !body.metricValues && !justPublished) {
      return NextResponse.json({ error: "No valid fields to update" }, { status: 400 });
    }

    // B-366: the same figure checks (and wording) as POST /api/companies/[id]/updates, before any write.
    if (Array.isArray(body.metricValues)) {
      const bad = metricEntriesError(body.metricValues);
      if (bad) return NextResponse.json({ error: bad }, { status: 400 });
    }

    // F152: every metric definition must belong to this update's company.
    const isAdmin = user!.roles.includes("ADMIN");
    if (Array.isArray(body.metricValues) && body.metricValues.length > 0) {
      const ids = Array.from(
        new Set(body.metricValues.map((mv: { metricDefinitionId: string }) => mv.metricDefinitionId))
      ).filter((v): v is string => typeof v === "string");
      const defs = await db.metricDefinition.findMany({
        where: { id: { in: ids } },
        select: { id: true, companyId: true },
      });
      const owned = new Map(defs.map((d) => [d.id, d.companyId]));
      const allOwn = body.metricValues.every(
        (mv: { metricDefinitionId: string }) => owned.get(mv.metricDefinitionId) === existing.companyId
      );
      if (!allOwn) {
        return NextResponse.json(
          { error: "That metric belongs to another company." },
          { status: 400 }
        );
      }
    }

    // Update fields and optionally replace metric values in a transaction
    // (the publish flip itself happens after, via publishUpdate())
    let changes: ReturnType<typeof figureChanges> | null = null;
    const saved = await db.$transaction(async (tx) => {
      // Part 49 (WS192): history for published updates only (Q185). The per-update lock (the same one the
      // figures list takes) keeps two saves, or a save and "Record figures", from mixing up the "before".
      const keep = existing.status === "SENT";
      if (keep) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`update-figures:${id}`}))`;
      const before = keep ? await tx.update.findUniqueOrThrow({ where: { id }, select: REVISION_SELECT }) : null;

      const result =
        Object.keys(data).length > 0
          ? await tx.update.update({ where: { id }, data })
          : await tx.update.findUniqueOrThrow({ where: { id } });

      // B-368: an explicit list — even an empty one (every box cleared) — replaces the update's figures.
      // No `metricValues` field at all (title-only saves, publish, schedule) leaves them alone.
      if (Array.isArray(body.metricValues)) {
        // Remove old metric values for this update and replace with new ones.
        // A figure left unchanged keeps its provenance tag (via/quote/enteredById/
        // origin); a changed one becomes the editor's own entry.
        const old = await tx.metricValue.findMany({ where: { updateId: id } });
        // Nothing to replace when there were no figures and none came in.
        if (old.length > 0 || body.metricValues.length > 0) {
          await tx.metricValue.deleteMany({ where: { updateId: id } });
          const incoming = body.metricValues.map(
            (mv: { metricDefinitionId: string; value: number; date: string }) => ({
              metricDefinitionId: mv.metricDefinitionId,
              value: mv.value,
              date: new Date(mv.date),
            })
          );
          const tags = carryProvenance(old, incoming, isAdmin ? user!.id : null);
          changes = figureChanges(old, incoming);
          if (incoming.length > 0) await tx.metricValue.createMany({
            data: incoming.map((mv: (typeof incoming)[number], i: number) => ({
              ...mv,
              updateId: id,
              ...(tags[i].enteredById ? { enteredById: tags[i].enteredById } : {}),
              ...(tags[i].via ? { via: tags[i].via } : {}),
              ...(tags[i].quote ? { quote: tags[i].quote } : {}),
              ...(tags[i].origin ? { origin: tags[i].origin } : {}),
            })),
          });
        }
      }

      // Part 49 (WS192): one revision row when a published update really changed (JC-EH-A/B), written in
      // this transaction so history can't silently miss an edit (JC-EH-C).
      let revisionId: string | null = null;
      let draft: RevisionDraft | null = null;
      if (before) {
        const after = await tx.update.findUniqueOrThrow({ where: { id }, select: REVISION_SELECT });
        const beforeFigures = figureSnapshot(before.metricValues);
        draft = revisionDraft(
          { title: before.title, period: before.period, body: before.body, figures: beforeFigures },
          { title: after.title, period: after.period, body: after.body, figures: figureSnapshot(after.metricValues) }
        );
        if (draft) {
          const rev = await tx.updateRevision.create({
            data: {
              updateId: id,
              editedById: user!.id,
              editedByEmail: user!.email ?? "unknown",
              changed: draft.changed,
              titleBefore: before.title,
              periodBefore: before.period,
              bodyBefore: before.body,
              figuresBefore: beforeFigures,
              titleAfter: draft.titleAfter,
              periodAfter: draft.periodAfter,
              bodyAfter: draft.bodyAfter,
              figuresAfter: draft.figuresAfter ?? undefined,
            },
            select: { id: true },
          });
          revisionId = rev.id;
        }
      }

      return { result, revisionId, draft };
    });
    let updated = saved.result;

    // B-366 (F212): audit rows for a web edit and a web publish. Ids, counts and flags only: never the
    // update's words, metric names or figures. Part 49 (F227): only the fields whose stored value really
    // changed (a published update: the revision's list; a draft: compared with the stored row).
    const fieldsChanged = (["title", "period", "body", "status", "scheduledFor"] as const).filter((k) => {
      if (!(k in data)) return false;
      if (k === "scheduledFor") {
        const next = data.scheduledFor as Date | null;
        return (next ? next.getTime() : null) !== (existing.scheduledFor ? existing.scheduledFor.getTime() : null);
      }
      if (k === "status") return data.status !== existing.status;
      if (existing.status === "SENT") return !!saved.draft?.changed.includes(k);
      return data[k] !== existing[k];
    });
    const figures = changes as ReturnType<typeof figureChanges> | null;
    const figuresMoved = !!figures && (figures.added > 0 || figures.removed > 0);
    if (fieldsChanged.length > 0 || figuresMoved || saved.revisionId) {
      await logAdminAction(user!, "UPDATE_EDITED", {
        targetType: "Update",
        targetId: id,
        metadata: {
          companyId: existing.companyId,
          updateId: id,
          fieldsChanged,
          wasPublished: existing.status === "SENT",
          ...(saved.revisionId ? { revisionId: saved.revisionId } : {}),
          ...(figures
            ? {
                metricValuesKept: figures.kept,
                metricValuesAdded: figures.added,
                metricValuesRemoved: figures.removed,
                addedDefinitionIds: figures.addedDefinitionIds,
                removedDefinitionIds: figures.removedDefinitionIds,
              }
            : {}),
        },
      });
    }

    if (justPublished) {
      const published = await publishUpdate(id);
      if (published) {
        updated = published;
        await logAdminAction(user!, "UPDATE_PUBLISHED", {
          targetType: "Update",
          targetId: id,
          metadata: { companyId: existing.companyId, updateId: id, wasScheduled: !!existing.scheduledFor },
        });
      }
    }

    return NextResponse.json(updated);
  } catch (err) {
    console.error("PATCH /api/updates/[id] error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
