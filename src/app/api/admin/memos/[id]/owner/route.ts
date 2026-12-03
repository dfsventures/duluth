export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-guard";
import { transferMemoOwner } from "@/lib/memo-actions";
import { memoResponse, readObjectBody } from "@/lib/memo-route";

// B-173 rev 3 (WS181.5): hand over. { toUserId, expectedVersion }. Owner only (Q168-A); the new owner must be an approved admin.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, error } = await requireAdmin();
    if (error) return error;
    const body = await readObjectBody(request);
    if (!body) return NextResponse.json({ error: "Invalid body" }, { status: 400 });
    return memoResponse(await transferMemoOwner(user!, id, { toUserId: body.toUserId, expectedVersion: body.expectedVersion }));
  } catch (err) {
    console.error("POST /api/admin/memos/[id]/owner error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
