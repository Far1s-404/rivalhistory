import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { handleApiError, parseBody, requireApiContext, ApiError } from "@/lib/api";

async function loadCompetitor(id: string, workspaceId: string) {
  const db = getDb();
  const [row] = await db
    .select()
    .from(schema.competitors)
    .where(and(eq(schema.competitors.id, id), eq(schema.competitors.workspaceId, workspaceId)))
    .limit(1);
  if (!row) throw new ApiError(404, "Competitor not found");
  return row;
}

const patchSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  importance: z.enum(["low", "medium", "high", "critical"]).optional(),
  notes: z.string().max(5000).optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
  industry: z.string().max(120).optional(),
  archive: z.boolean().optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { workspace, session } = await requireApiContext();
    await loadCompetitor(id, workspace.id);
    const body = await parseBody(req, patchSchema);
    const db = getDb();
    const [updated] = await db
      .update(schema.competitors)
      .set({
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.importance !== undefined ? { importance: body.importance } : {}),
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
        ...(body.tags !== undefined ? { tags: body.tags } : {}),
        ...(body.industry !== undefined ? { industry: body.industry } : {}),
        ...(body.archive !== undefined ? { archivedAt: body.archive ? new Date() : null } : {}),
        updatedAt: new Date(),
      })
      .where(eq(schema.competitors.id, id))
      .returning();
    await db.insert(schema.auditLogs).values({
      workspaceId: workspace.id,
      userId: session.user.id,
      action: "competitor.update",
      targetType: "competitor",
      targetId: id,
      detail: body,
    });
    return NextResponse.json({ competitor: updated });
  } catch (e) {
    return handleApiError(e);
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { workspace, session } = await requireApiContext();
    await loadCompetitor(id, workspace.id);
    const db = getDb();
    await db.delete(schema.competitors).where(eq(schema.competitors.id, id));
    await db.insert(schema.auditLogs).values({
      workspaceId: workspace.id,
      userId: session.user.id,
      action: "competitor.delete",
      targetType: "competitor",
      targetId: id,
    });
    return NextResponse.json({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
