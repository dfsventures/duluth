export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireCompanyWriteAccess } from "@/lib/auth-guard";
import { sendTeamInviteEmail, sendMemberAddedEmail } from "@/lib/email";
import { checkRateLimit } from "@/lib/rate-limit";
import { generateSetupToken, isSetupTokenExpired } from "@/lib/setup-token";
import { ORG_NAME } from "@/lib/org";

const INVITE_REFUSED = `We couldn't invite this person. Please ask the ${ORG_NAME} team to add them.`;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { user, error } = await requireCompanyWriteAccess(id);
    if (error) return error;

    // Must be admin or OWNER of this company
    const callerIsAdmin = user.roles.includes("ADMIN");
    if (!callerIsAdmin) {
      const callerMembership = await db.userCompanyMembership.findUnique({
        where: { userId_companyId: { userId: user.id, companyId: id } },
      });
      if (callerMembership?.role !== "OWNER") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    // F50/WS57: cap invite emails per inviter (the abuse unit is one account
    // blasting invites, so key on user id, not IP). 20/hour, confirmed by Joseph.
    if (!(await checkRateLimit("member-invite", user.id, 20))) {
      return NextResponse.json(
        { error: "Too many invitations. Try again in an hour." },
        { status: 429 }
      );
    }

    const body = await request.json();
    const email = (body.email ?? "").trim().toLowerCase();
    const role: string = body.role ?? "MEMBER";

    if (!email) {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }
    if (!["MEMBER", "VIEWER"].includes(role)) {
      return NextResponse.json(
        { error: "Role must be MEMBER or VIEWER" },
        { status: 400 }
      );
    }

    const company = await db.company.findUnique({ where: { id } });
    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    const existingUser = await db.user.findUnique({ where: { email } });

    if (existingUser) {
      // PENDING or REJECTED: only an admin can vouch for them (approve and invite). A company
      // owner gets the same neutral refusal whichever state the account is in.
      if (existingUser.status === "PENDING" || existingUser.status === "REJECTED") {
        if (!callerIsAdmin) {
          return NextResponse.json({ error: INVITE_REFUSED }, { status: 403 });
        }
        const { token, tokenExpiresAt } = generateSetupToken();
        await db.user.update({
          where: { id: existingUser.id },
          data: { status: "APPROVED", approvalToken: token, tokenExpiresAt },
        });

        const existingMembership = await db.userCompanyMembership.findUnique({
          where: { userId_companyId: { userId: existingUser.id, companyId: id } },
        });
        const membership =
          existingMembership ??
          (await db.userCompanyMembership.create({
            data: { userId: existingUser.id, companyId: id, role: role as "MEMBER" | "VIEWER" },
          }));

        sendTeamInviteEmail({
          toEmail: existingUser.email,
          inviterName: user.name ?? null,
          companyName: company.name,
          token,
        }).catch((err) => console.error("Failed to send team-invite email:", err));

        return NextResponse.json({
          membershipId: membership.id,
          userId: existingUser.id,
          name: existingUser.name,
          email: existingUser.email,
          userRoles: existingUser.roles,
          membershipRole: membership.role,
        });
      }

      // APPROVED — from here on status is APPROVED
      // Check membership up front so all sub-cases below can use it
      const existingMembership = await db.userCompanyMembership.findUnique({
        where: { userId_companyId: { userId: existingUser.id, companyId: id } },
      });

      if (!existingUser.passwordHash) {
        // Account exists but password was never set — generate/reuse setup token
        const tokenExpired = isSetupTokenExpired(existingUser);

        let activeToken: string;

        if (existingUser.approvalToken && !tokenExpired) {
          activeToken = existingUser.approvalToken;
        } else {
          const { token, tokenExpiresAt } = generateSetupToken();
          await db.user.update({
            where: { id: existingUser.id },
            data: { approvalToken: token, tokenExpiresAt },
          });
          activeToken = token;
        }

        if (existingMembership) {
          // Already a member but never finished setup — resend the invite email
          sendTeamInviteEmail({
            toEmail: existingUser.email,
            inviterName: user.name ?? null,
            companyName: company.name,
            token: activeToken,
          }).catch((err) => console.error("Failed to resend team-invite email:", err));

          return NextResponse.json({
            membershipId: existingMembership.id,
            userId: existingUser.id,
            name: existingUser.name,
            email: existingUser.email,
            userRoles: existingUser.roles,
            membershipRole: existingMembership.role,
          });
        }

        const membership = await db.userCompanyMembership.create({
          data: { userId: existingUser.id, companyId: id, role: role as "MEMBER" | "VIEWER" },
        });

        sendTeamInviteEmail({
          toEmail: existingUser.email,
          inviterName: user.name ?? null,
          companyName: company.name,
          token: activeToken,
        }).catch((err) => console.error("Failed to send team-invite email:", err));

        return NextResponse.json({
          membershipId: membership.id,
          userId: existingUser.id,
          name: existingUser.name,
          email: existingUser.email,
          userRoles: existingUser.roles,
          membershipRole: membership.role,
        });
      }

      // Fully active user (has password)
      if (existingMembership) {
        return NextResponse.json(
          { error: "User is already a member of this company" },
          { status: 409 }
        );
      }

      const membership = await db.userCompanyMembership.create({
        data: { userId: existingUser.id, companyId: id, role: role as "MEMBER" | "VIEWER" },
      });

      // Generate a fresh token so the email has a direct set-password link.
      // This lets recipients access the platform without needing to know their
      // existing credentials — clicking the link sets (or resets) their password
      // and signs them in automatically.
      const { token: memberToken, tokenExpiresAt: memberTokenExpiresAt } = generateSetupToken();
      await db.user.update({
        where: { id: existingUser.id },
        data: { approvalToken: memberToken, tokenExpiresAt: memberTokenExpiresAt },
      });

      sendMemberAddedEmail({
        toEmail: existingUser.email,
        inviterName: user.name ?? null,
        companyName: company.name,
        token: memberToken,
      }).catch((err) => console.error("Failed to send member-added email:", err));

      return NextResponse.json({
        membershipId: membership.id,
        userId: existingUser.id,
        name: existingUser.name,
        email: existingUser.email,
        userRoles: existingUser.roles,
        membershipRole: membership.role,
      });
    }

    // No user found — create account (APPROVED, no password yet) + membership
    const { token, tokenExpiresAt } = generateSetupToken();

    const newUser = await db.user.create({
      data: {
        email,
        status: "APPROVED",
        approvalToken: token,
        tokenExpiresAt,
      },
    });

    const membership = await db.userCompanyMembership.create({
      data: { userId: newUser.id, companyId: id, role: role as "MEMBER" | "VIEWER" },
    });

    sendTeamInviteEmail({
      toEmail: email,
      inviterName: user.name ?? null,
      companyName: company.name,
      token,
    }).catch((err) => console.error("Failed to send team-invite email:", err));

    return NextResponse.json({
      membershipId: membership.id,
      userId: newUser.id,
      name: newUser.name,
      email: newUser.email,
      userRoles: newUser.roles,
      membershipRole: membership.role,
    });
  } catch (err) {
    console.error("POST /api/companies/[id]/members/invite error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
