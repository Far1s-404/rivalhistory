import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { handleApiError, parseBody, requireApiContext, ApiError } from "@/lib/api";
import { enqueue } from "@/lib/queue";

const patchSchema = z.object({
  frequency: z.enum(["hourly", "every_6_hours", "every_12_hours", "daily", "weekly"]).optional(),
  status: z.enum(["active", "paused"]).optional(),
  crawlNow: z.boolean().optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { workspace, session } = await requireApiContext();
    const body = await parseBody(req, patchSchema);
    const db = getDb();
    const [page] = await db
      .select()
      .from(schema.monitoredPages)
      .where(and(eq(schema.monitoredPages.id, id), eq(schema.monitoredPages.workspaceId, workspace.id)))
      .limit(1);
    if (!page) throw new ApiError(404, "Page not found");

    const [updated] = await db
      .update(schema.monitoredPages)
      .set({
        ...(body.frequency ? { frequency: body.frequency } : {}),
        ...(body.status ? { status: body.status, lastError: null } : {}),
        updatedAt: new Date(),
      })
      .where(eq(schema.monitoredPages.id, id))
      .returning();

    if (body.crawlNow) {
      await enqueue("crawl_page", { pageId: id, workspaceId: workspace.id }, { priority: 5 });
    }
    if (body.status || body.frequency) {
      await db.insert(schema.auditLogs).values({
        workspaceId: workspace.id,
        userId: session.user.id,
        action: "page.update",
        targetType: "monitored_page",
        targetId: id,
        detail: { frequency: body.frequency, status: body.status },
      });
    }
    return NextResponse.json({ page: updated });
  } catch (e) {
    return handleApiError(e);
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { workspace, session } = await requireApiContext();
    const db = getDb();
    const [page] = await db
      .select()
      .from(schema.monitoredPages)
      .where(and(eq(schema.monitoredPages.id, id), eq(schema.monitoredPages.workspaceId, workspace.id)))
      .limit(1);
    if (!page) throw new ApiError(404, "Page not found");
    await db.delete(schema.monitoredPages).where(eq(schema.monitoredPages.id, id));
    await db.insert(schema.auditLogs).values({
      workspaceId: workspace.id,
      userId: session.user.id,
      action: "page.delete",
      targetType: "monitored_page",
      targetId: id,
    });
    return NextResponse.json({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
