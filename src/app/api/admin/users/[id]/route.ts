export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth-guard";
import { logAdminAction } from "@/lib/audit";

// Settings → Email tick boxes. Accepts receivesDigest and/or receivesBroadcastCopy
// (Part 50) as booleans; only what was sent is written.
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { user: actor, error } = await requireAdmin();
    if (error) return error;

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const data: { receivesDigest?: boolean; receivesBroadcastCopy?: boolean } = {};
    if (typeof body?.receivesDigest === "boolean") data.receivesDigest = body.receivesDigest;
    if (typeof body?.receivesBroadcastCopy === "boolean") data.receivesBroadcastCopy = body.receivesBroadcastCopy;
    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
    }

    const targetUser = await db.user.update({
      where: { id },
      data,
      select: { id: true, name: true, email: true, receivesDigest: true, receivesBroadcastCopy: true },
    });

    if (data.receivesDigest !== undefined) {
      await logAdminAction(actor!, "ADMIN_DIGEST_SUBSCRIPTION_UPDATED", { targetType: "User", targetId: id, metadata: { receivesDigest: data.receivesDigest } });
    }
    if (data.receivesBroadcastCopy !== undefined) {
      await logAdminAction(actor!, "ADMIN_BROADCAST_COPY_UPDATED", { targetType: "User", targetId: id, metadata: { receivesBroadcastCopy: data.receivesBroadcastCopy } });
    }
    return NextResponse.json(targetUser);
  } catch (err) {
    console.error("PATCH /api/admin/users/[id] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
