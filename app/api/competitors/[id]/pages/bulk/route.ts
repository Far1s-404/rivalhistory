import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { handleApiError, parseBody, requireApiContext, ApiError } from "@/lib/api";
import { validateOutboundUrl } from "@/lib/ssrf";
import { normalizeUrl } from "@/lib/url";
import { guessCategory } from "@/lib/page-category";
import { enqueue } from "@/lib/queue";
import { collapseProductUrls } from "@/lib/crawler/dedupe";

const bulkSchema = z.object({
  urls: z.array(z.url()).min(1).max(40),
  frequency: z.enum(["hourly", "every_6_hours", "every_12_hours", "daily", "weekly"]).optional(),
});

/** Adds multiple monitored pages at once (onboarding, discovery selection). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { workspace, session } = await requireApiContext();
    const body = await parseBody(req, bulkSchema);
    const db = getDb();
    const [competitor] = await db
      .select()
      .from(schema.competitors)
      .where(and(eq(schema.competitors.id, id), eq(schema.competitors.workspaceId, workspace.id)))
      .limit(1);
    if (!competitor) throw new ApiError(404, "Competitor not found");

    const added = [];
    const skipped: string[] = [];
    // one URL per product: drop handle variants (socks-1) and products we already watch
    const existing = await db.select({ url: schema.monitoredPages.url }).from(schema.monitoredPages).where(eq(schema.monitoredPages.competitorId, id));
    const { kept, dropped } = collapseProductUrls(body.urls.map((url) => ({ url })), existing.map((e) => e.url));
    for (const d of dropped) skipped.push(d.url);
    for (const { url: raw } of kept) {
      let url: string;
      try {
        url = validateOutboundUrl(raw).toString();
      } catch {
        skipped.push(raw);
        continue;
      }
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
          discoveredAutomatically: true,
        })
        .onConflictDoNothing({ target: [schema.monitoredPages.competitorId, schema.monitoredPages.normalizedUrl] })
        .returning();
      if (page) {
        added.push(page);
        await enqueue("crawl_page", { pageId: page.id, workspaceId: workspace.id }, { priority: 10 });
      } else {
        skipped.push(raw);
      }
    }
    await db.insert(schema.auditLogs).values({
      workspaceId: workspace.id, userId: session.user.id,
      action: "page.bulk_add", targetType: "competitor", targetId: id,
      detail: { added: added.length, skipped: skipped.length },
    });
    return NextResponse.json({ added: added.length, skipped, duplicates: dropped.length }, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
