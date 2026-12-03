import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { handleApiError, parseBody, ApiError } from "@/lib/api";
import { getSession } from "@/lib/session";

const acceptSchema = z.object({ token: z.string().min(16) });

export async function POST(req: Request) {
  try {
    const session = await getSession();
    if (!session) throw new ApiError(401, "Sign in to accept the invitation");
    const body = await parseBody(req, acceptSchema);
    const db = getDb();
    const [inv] = await db.select().from(schema.workspaceInvitations).where(eq(schema.workspaceInvitations.token, body.token)).limit(1);
    if (!inv || inv.status !== "pending") throw new ApiError(404, "Invitation not found or already used");
    if (inv.expiresAt < new Date()) {
      await db.update(schema.workspaceInvitations).set({ status: "expired" }).where(eq(schema.workspaceInvitations.id, inv.id));
      throw new ApiError(410, "This invitation has expired");
    }
    if (inv.email.toLowerCase() !== session.user.email.toLowerCase()) {
      throw new ApiError(403, `This invitation was sent to ${inv.email}. Sign in with that address to accept it.`);
    }
    await db.insert(schema.workspaceMembers).values({ workspaceId: inv.workspaceId, userId: session.user.id, role: inv.role })
      .onConflictDoNothing({ target: [schema.workspaceMembers.workspaceId, schema.workspaceMembers.userId] });
    await db.update(schema.workspaceInvitations).set({ status: "accepted" }).where(eq(schema.workspaceInvitations.id, inv.id));
    return NextResponse.json({ accepted: true, workspaceId: inv.workspaceId });
  } catch (e) {
    return handleApiError(e);
  }
}
