export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth-guard";
import { logAdminAction } from "@/lib/audit";
import { cleanCopyAddress, MAX_COPY_EXTRAS } from "@/lib/broadcast-copy-recipients";

// Part 50 (WS197.2): the "Additional recipients" of Settings → Email → Broadcast copies.
// Modelled on /api/admin/digest-recipients, with a real address check, a refusal for
// team admins' own addresses (they have a tick box) and a cap of MAX_COPY_EXTRAS.
export async function GET() {
  try {
    const { error } = await requireAdmin();
    if (error) return error;

    const recipients = await db.broadcastCopyRecipient.findMany({
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json(recipients);
  } catch (err) {
    console.error("GET /api/admin/broadcast-copy-recipients error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { user, error } = await requireAdmin();
    if (error) return error;

    const body = (await request.json().catch(() => null)) as { email?: unknown } | null;
    const email = cleanCopyAddress(body?.email);
    if (!email) {
      return NextResponse.json({ error: "That doesn't look like an email address." }, { status: 400 });
    }

    const admin = await db.user.findFirst({
      where: { roles: { has: "ADMIN" }, email: { equals: email, mode: "insensitive" } },
      select: { id: true },
    });
    if (admin) {
      return NextResponse.json({ error: "Already on the list as a team admin." }, { status: 400 });
    }

    // Adding an address that is already there stays idempotent (upsert), even at the cap.
    const existing = await db.broadcastCopyRecipient.findUnique({ where: { email } });
    if (!existing && (await db.broadcastCopyRecipient.count()) >= MAX_COPY_EXTRAS) {
      return NextResponse.json({ error: `You can add up to ${MAX_COPY_EXTRAS} addresses.` }, { status: 400 });
    }

    const recipient = await db.broadcastCopyRecipient.upsert({
      where: { email },
      create: { email },
      update: {},
    });

    await logAdminAction(user!, "BROADCAST_COPY_RECIPIENT_ADDED", {
      targetType: "BroadcastCopyRecipient",
      targetId: recipient.id,
      metadata: { email: recipient.email },
    });
    return NextResponse.json(recipient, { status: 201 });
  } catch (err) {
    console.error("POST /api/admin/broadcast-copy-recipients error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
