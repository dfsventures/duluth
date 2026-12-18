export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth-guard";
import { logAdminAction } from "@/lib/audit";
import { checkWebUrlField } from "@/lib/web-url-field";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAdmin();
  if (error) return error;

  const { id } = await params;
  const provider = await db.serviceProvider.findUnique({
    where: { id },
    include: {
      category: true,
      endorsements: {
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: "desc" },
      },
      submittedBy: { select: { id: true, name: true, email: true } },
    },
  });

  if (!provider) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(provider);
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireAdmin();
  if (error) return error;

  const { id } = await params;
  const body = await request.json();

  const provider = await db.serviceProvider.findUnique({ where: { id } });
  if (!provider) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const websiteField = checkWebUrlField(body.website);
  if (!websiteField.ok) return NextResponse.json({ error: websiteField.error }, { status: 400 });
  const linkedinField = checkWebUrlField(body.linkedin);
  if (!linkedinField.ok) return NextResponse.json({ error: linkedinField.error }, { status: 400 });

  const updated = await db.serviceProvider.update({
    where: { id },
    data: {
      ...(body.status !== undefined ? { status: body.status } : {}),
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.type !== undefined ? { type: body.type } : {}),
      ...(websiteField.value !== undefined ? { website: websiteField.value } : {}),
      ...(linkedinField.value !== undefined ? { linkedin: linkedinField.value } : {}),
      ...(body.categoryId !== undefined ? { categoryId: body.categoryId } : {}),
      ...(body.description !== undefined ? { description: body.description || null } : {}),
      ...(body.contactEmail !== undefined ? { contactEmail: body.contactEmail || null } : {}),
      ...(body.country !== undefined ? { country: body.country || null } : {}),
      ...(body.city !== undefined ? { city: body.city || null } : {}),
    },
    include: {
      category: { select: { id: true, name: true } },
      endorsements: {
        select: { id: true, userId: true, note: true, createdAt: true, user: { select: { id: true, name: true } } },
      },
    },
  });

  await logAdminAction(user!, "PROVIDER_UPDATED", {
    targetType: "ServiceProvider",
    targetId: id,
    metadata: body.status !== undefined ? { statusFrom: provider.status, statusTo: body.status } : undefined,
  });
  return NextResponse.json(updated);
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireAdmin();
  if (error) return error;

  const { id } = await params;
  await db.serviceProvider.delete({ where: { id } });
  await logAdminAction(user!, "PROVIDER_DELETED", { targetType: "ServiceProvider", targetId: id });
  return NextResponse.json({ ok: true });
}
