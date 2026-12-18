import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import type { UserRole } from "@prisma/client";
import { canWriteCompany } from "@/lib/company-roles";

/**
 * Get the current session user, or return a 401 response.
 * Optionally require a specific role.
 */
export async function requireAuth(requiredRole?: UserRole) {
  const session = await auth();

  if (!session?.user) {
    return { user: null, error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  if (session.user.status !== "APPROVED") {
    return { user: null, error: NextResponse.json({ error: "Account not approved" }, { status: 403 }) };
  }

  if (requiredRole && !session.user.roles.includes(requiredRole)) {
    return { user: null, error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }

  return { user: session.user, error: null };
}

/**
 * Check if the current user is an admin.
 */
export async function requireAdmin() {
  return requireAuth("ADMIN");
}

/**
 * Check if the current user has access to a specific company. Any membership
 * role passes, so use this for reads. Routes that change company data use
 * requireCompanyWriteAccess instead.
 */
export async function requireCompanyAccess(companyId: string) {
  return companyGuard(companyId, false);
}

/**
 * Same as requireCompanyAccess, but a member with the read-only VIEWER role
 * gets a 403. Admins, OWNERs and MEMBERs pass. Use this on every handler that
 * changes company-scoped data on behalf of a company member.
 */
export async function requireCompanyWriteAccess(companyId: string) {
  return companyGuard(companyId, true);
}

async function companyGuard(companyId: string, write: boolean) {
  const { user, error } = await requireAuth();
  if (error) return { user: null, error };

  // Admins can access any company
  if (user!.roles.includes("ADMIN")) return { user: user!, error: null };

  // Founders must be a member of the company
  const { db } = await import("@/lib/db");
  const membership = await db.userCompanyMembership.findUnique({
    where: {
      userId_companyId: { userId: user!.id, companyId },
    },
  });

  if (!membership) {
    return { user: null, error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }

  if (write && !canWriteCompany(membership.role)) {
    return {
      user: null,
      error: NextResponse.json(
        { error: "Your team role is view only. Ask a company owner to change it." },
        { status: 403 }
      ),
    };
  }

  return { user: user!, error: null };
}
