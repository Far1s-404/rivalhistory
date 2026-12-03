import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { handleApiError, parseBody, requireApiContext, ApiError } from "@/lib/api";
import { sendEmail } from "@/lib/email";
import { env, emailConfigured } from "@/lib/env";

async function requireAdmin(workspaceId: string, userId: string) {
  const db = getDb();
  const [m] = await db.select().from(schema.workspaceMembers)
    .where(and(eq(schema.workspaceMembers.workspaceId, workspaceId), eq(schema.workspaceMembers.userId, userId))).limit(1);
  if (!m || (m.role !== "owner" && m.role !== "admin")) throw new ApiError(403, "Only owners and admins can invite");
}

export async function GET() {
  try {
    const { workspace } = await requireApiContext();
    const db = getDb();
    const invitations = await db.select().from(schema.workspaceInvitations)
      .where(and(eq(schema.workspaceInvitations.workspaceId, workspace.id), eq(schema.workspaceInvitations.status, "pending")));
    return NextResponse.json({ invitations, emailConfigured: emailConfigured() });
  } catch (e) {
    return handleApiError(e);
  }
}

const inviteSchema = z.object({ email: z.email(), role: z.enum(["admin", "member", "viewer"]).default("member") });

export async function POST(req: Request) {
  try {
    const { workspace, session } = await requireApiContext();
    await requireAdmin(workspace.id, session.user.id);
    const body = await parseBody(req, inviteSchema);
    const email = body.email.toLowerCase().trim();
    const db = getDb();
    // already a member?
    const users = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
    if (users[0]) {
      const [m] = await db.select().from(schema.workspaceMembers)
        .where(and(eq(schema.workspaceMembers.workspaceId, workspace.id), eq(schema.workspaceMembers.userId, users[0].id))).limit(1);
      if (m) throw new ApiError(409, "That person is already a member");
    }
    const token = randomBytes(24).toString("hex");
    const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000);
    const [invitation] = await db.insert(schema.workspaceInvitations).values({
      workspaceId: workspace.id, email, role: body.role, token, invitedBy: session.user.id, expiresAt,
    }).onConflictDoNothing({ target: [schema.workspaceInvitations.workspaceId, schema.workspaceInvitations.email] }).returning();
    if (!invitation) throw new ApiError(409, "A pending invitation already exists for this email");
    const link = `${env.appUrl}/invite/${token}`;
    let emailed = false;
    if (emailConfigured()) {
      const r = await sendEmail(
        email,
        `${session.user.name} invited you to ${workspace.name} on RivalHistory`,
        `You were invited to join the workspace "${workspace.name}" as ${body.role}. Accept: ${link} (expires in 7 days)`,
      );
      emailed = r.sent;
    }
    return NextResponse.json({ invitation, link, emailed }, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}

export async function DELETE(req: Request) {
  try {
    const { workspace, session } = await requireApiContext();
    await requireAdmin(workspace.id, session.user.id);
    const id = new URL(req.url).searchParams.get("id");
    if (!id) throw new ApiError(400, "id required");
    const db = getDb();
    await db.update(schema.workspaceInvitations).set({ status: "revoked" })
      .where(and(eq(schema.workspaceInvitations.id, id), eq(schema.workspaceInvitations.workspaceId, workspace.id)));
    return NextResponse.json({ revoked: true });
  } catch (e) {
    return handleApiError(e);
  }
}
