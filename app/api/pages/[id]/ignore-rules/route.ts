import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { handleApiError, parseBody, requireApiContext, ApiError } from "@/lib/api";

async function loadPage(id: string, workspaceId: string) {
  const db = getDb();
  const [page] = await db
    .select()
    .from(schema.monitoredPages)
    .where(and(eq(schema.monitoredPages.id, id), eq(schema.monitoredPages.workspaceId, workspaceId)))
    .limit(1);
  if (!page) throw new ApiError(404, "Page not found");
  return page;
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { workspace } = await requireApiContext();
    await loadPage(id, workspace.id);
    const db = getDb();
    const rules = await db.select().from(schema.pageIgnoreRules).where(eq(schema.pageIgnoreRules.pageId, id));
    return NextResponse.json({ rules });
  } catch (e) {
    return handleApiError(e);
  }
}

const ruleSchema = z.object({ selector: z.string().min(1).max(300) });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { workspace, session } = await requireApiContext();
    await loadPage(id, workspace.id);
    const body = await parseBody(req, ruleSchema);
    const db = getDb();
    const [rule] = await db
      .insert(schema.pageIgnoreRules)
      .values({ workspaceId: workspace.id, pageId: id, selector: body.selector.trim() })
      .returning();
    await db.insert(schema.auditLogs).values({
      workspaceId: workspace.id, userId: session.user.id,
      action: "ignore_rule.add", targetType: "monitored_page", targetId: id, detail: body,
    });
    return NextResponse.json({ rule }, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { workspace } = await requireApiContext();
    await loadPage(id, workspace.id);
    const ruleId = new URL(req.url).searchParams.get("ruleId");
    if (!ruleId) throw new ApiError(400, "ruleId required");
    const db = getDb();
    await db.delete(schema.pageIgnoreRules).where(and(eq(schema.pageIgnoreRules.id, ruleId), eq(schema.pageIgnoreRules.pageId, id)));
    return NextResponse.json({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
