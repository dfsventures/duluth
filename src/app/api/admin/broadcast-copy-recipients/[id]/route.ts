export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth-guard";
import { logAdminAction } from "@/lib/audit";

// Part 50 (WS197.2): remove one "Additional recipient" from Broadcast copies.
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { user, error } = await requireAdmin();
    if (error) return error;

    const existing = await db.broadcastCopyRecipient.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Recipient not found" }, { status: 404 });

    await db.broadcastCopyRecipient.delete({ where: { id } });
    await logAdminAction(user!, "BROADCAST_COPY_RECIPIENT_REMOVED", {
      targetType: "BroadcastCopyRecipient",
      targetId: id,
      metadata: { email: existing.email },
    });
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    console.error("DELETE /api/admin/broadcast-copy-recipients/[id] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
