import { NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { handleApiError, parseBody, requireApiContext, ApiError } from "@/lib/api";

async function callerRole(workspaceId: string, userId: string) {
  const db = getDb();
  const [m] = await db.select().from(schema.workspaceMembers)
    .where(and(eq(schema.workspaceMembers.workspaceId, workspaceId), eq(schema.workspaceMembers.userId, userId))).limit(1);
  return m?.role ?? null;
}

async function requireAdmin(workspaceId: string, userId: string) {
  const role = await callerRole(workspaceId, userId);
  if (role !== "owner" && role !== "admin") throw new ApiError(403, "Only owners and admins can manage the team");
  return role;
}

export async function GET() {
  try {
    const { workspace } = await requireApiContext();
    const db = getDb();
    const members = await db
      .select({ userId: schema.workspaceMembers.userId, role: schema.workspaceMembers.role, createdAt: schema.workspaceMembers.createdAt, name: schema.users.name, email: schema.users.email })
      .from(schema.workspaceMembers)
      .innerJoin(schema.users, eq(schema.workspaceMembers.userId, schema.users.id))
      .where(eq(schema.workspaceMembers.workspaceId, workspace.id));
    return NextResponse.json({ members });
  } catch (e) {
    return handleApiError(e);
  }
}

const patchSchema = z.object({ userId: z.string().min(1), role: z.enum(["admin", "member", "viewer"]) });

export async function PATCH(req: Request) {
  try {
    const { workspace, session } = await requireApiContext();
    await requireAdmin(workspace.id, session.user.id);
    const body = await parseBody(req, patchSchema);
    if (body.userId === session.user.id) throw new ApiError(400, "You cannot change your own role");
    const db = getDb();
    const [target] = await db.select().from(schema.workspaceMembers)
      .where(and(eq(schema.workspaceMembers.workspaceId, workspace.id), eq(schema.workspaceMembers.userId, body.userId))).limit(1);
    if (!target) throw new ApiError(404, "Member not found");
    if (target.role === "owner") throw new ApiError(400, "The owner's role cannot be changed");
    const [updated] = await db.update(schema.workspaceMembers).set({ role: body.role })
      .where(and(eq(schema.workspaceMembers.workspaceId, workspace.id), eq(schema.workspaceMembers.userId, body.userId))).returning();
    return NextResponse.json({ member: updated });
  } catch (e) {
    return handleApiError(e);
  }
}

export async function DELETE(req: Request) {
  try {
    const { workspace, session } = await requireApiContext();
    await requireAdmin(workspace.id, session.user.id);
    const userId = new URL(req.url).searchParams.get("userId");
    if (!userId) throw new ApiError(400, "userId required");
    if (userId === session.user.id) throw new ApiError(400, "You cannot remove yourself");
    const db = getDb();
    const [target] = await db.select().from(schema.workspaceMembers)
      .where(and(eq(schema.workspaceMembers.workspaceId, workspace.id), eq(schema.workspaceMembers.userId, userId))).limit(1);
    if (!target) throw new ApiError(404, "Member not found");
    if (target.role === "owner") throw new ApiError(400, "The owner cannot be removed");
    await db.delete(schema.workspaceMembers)
      .where(and(eq(schema.workspaceMembers.workspaceId, workspace.id), eq(schema.workspaceMembers.userId, userId)));
    return NextResponse.json({ removed: true });
  } catch (e) {
    return handleApiError(e);
  }
}
