import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { handleApiError, parseBody, requireApiContext, ApiError } from "@/lib/api";
import { validateOutboundUrl } from "@/lib/ssrf";
import { normalizeUrl } from "@/lib/url";
import { enqueue } from "@/lib/queue";
import { guessCategory } from "@/lib/page-category";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { workspace } = await requireApiContext();
    const db = getDb();
    const rows = await db
      .select()
      .from(schema.monitoredPages)
      .where(and(eq(schema.monitoredPages.competitorId, id), eq(schema.monitoredPages.workspaceId, workspace.id)))
      .orderBy(asc(schema.monitoredPages.createdAt));
    return NextResponse.json({ pages: rows });
  } catch (e) {
    return handleApiError(e);
  }
}

const addPageSchema = z.object({
  url: z.url(),
  frequency: z.enum(["hourly", "every_6_hours", "every_12_hours", "daily", "weekly"]).optional(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { workspace, session } = await requireApiContext();
    const body = await parseBody(req, addPageSchema);
    let url: string;
    try {
      url = validateOutboundUrl(body.url).toString();
    } catch {
      throw new ApiError(400, "Invalid or unsupported URL (http/https public sites only)");
    }
    const db = getDb();
    const [competitor] = await db
      .select()
      .from(schema.competitors)
      .where(and(eq(schema.competitors.id, id), eq(schema.competitors.workspaceId, workspace.id)))
      .limit(1);
    if (!competitor) throw new ApiError(404, "Competitor not found");

    const normalized = normalizeUrl(url);
    const [page] = await db
      .insert(schema.monitoredPages)
      .values({
        workspaceId: workspace.id,
        competitorId: id,
        url,
        normalizedUrl: normalized,
        category: guessCategory(url),
        frequency: body.frequency ?? "daily",
        status: "pending",
        nextCrawlAt: new Date(),
      })
      .onConflictDoNothing({ target: [schema.monitoredPages.competitorId, schema.monitoredPages.normalizedUrl] })
      .returning();
    if (!page) throw new ApiError(409, "This URL is already monitored for this competitor");

    // Queue the initial snapshot immediately
    await enqueue("crawl_page", { pageId: page.id, workspaceId: workspace.id }, { priority: 10 });

    await db.insert(schema.auditLogs).values({
      workspaceId: workspace.id,
      userId: session.user.id,
      action: "page.add",
      targetType: "monitored_page",
      targetId: page.id,
      detail: { url },
    });
    return NextResponse.json({ page }, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
