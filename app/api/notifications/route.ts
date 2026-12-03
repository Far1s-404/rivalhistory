import { NextResponse } from "next/server";
import { desc, eq, and, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { handleApiError, requireApiContext } from "@/lib/api";

export async function GET() {
  try {
    const { session, workspace } = await requireApiContext();
    const db = getDb();
    const rows = await db
      .select()
      .from(schema.notifications)
      .where(and(eq(schema.notifications.workspaceId, workspace.id), eq(schema.notifications.userId, session.user.id)))
      .orderBy(desc(schema.notifications.createdAt))
      .limit(100);
    return NextResponse.json({ notifications: rows });
  } catch (e) {
    return handleApiError(e);
  }
}

export async function PATCH() {
  try {
    const { session, workspace } = await requireApiContext();
    const db = getDb();
    await db
      .update(schema.notifications)
      .set({ readAt: new Date() })
      .where(and(
        eq(schema.notifications.workspaceId, workspace.id),
        eq(schema.notifications.userId, session.user.id),
        isNull(schema.notifications.readAt)
      ));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
