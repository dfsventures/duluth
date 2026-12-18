export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { requireCompanyAccess } from "@/lib/auth-guard";
import { generateUpdateHTML } from "@/lib/pdf";
import { db } from "@/lib/db";

// The printable page needs only its own inline styles and images (in-app and https). No script
// runs on it. next.config.js leaves this route out of its site-wide CSP so only this one applies.
const UPDATE_PAGE_CSP = [
  "default-src 'none'",
  "script-src 'none'",
  "style-src 'unsafe-inline'",
  "img-src 'self' https: data:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join("; ");

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const update = await db.update.findUnique({
      where: { id },
      select: { companyId: true },
    });
    if (!update) {
      return NextResponse.json({ error: "Update not found" }, { status: 404 });
    }

    const { error } = await requireCompanyAccess(update.companyId);
    if (error) return error;

    const html = await generateUpdateHTML(id);
    if (!html) {
      return NextResponse.json({ error: "Failed to generate" }, { status: 500 });
    }

    return new NextResponse(html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": UPDATE_PAGE_CSP,
      },
    });
  } catch (err) {
    console.error("GET /api/updates/[id]/pdf error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
