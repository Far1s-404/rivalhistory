import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { handleApiError, requireApiContext, ApiError } from "@/lib/api";
import { discoverPages } from "@/lib/crawler/discover";
import { allowedByRobots } from "@/lib/crawler/robots";
import { pickSensiblePages } from "@/lib/crawler/pick";
import { collapseProductUrls } from "@/lib/crawler/dedupe";
import { normalizeUrl } from "@/lib/url";
import { enqueue } from "@/lib/queue";

/** Discovers monitorable pages on the competitor's site (sitemap + links). */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { workspace } = await requireApiContext();
    const db = getDb();
    const [competitor] = await db
      .select()
      .from(schema.competitors)
      .where(and(eq(schema.competitors.id, id), eq(schema.competitors.workspaceId, workspace.id)))
      .limit(1);
    if (!competitor) throw new ApiError(404, "Competitor not found");
    const discovered = await discoverPages(competitor.url);
    const existing = await db
      .select({ normalizedUrl: schema.monitoredPages.normalizedUrl })
      .from(schema.monitoredPages)
      .where(eq(schema.monitoredPages.competitorId, id));
    const have = new Set(existing.map((e) => e.normalizedUrl));
    const { kept: uniqueDiscovered, dropped: duplicateUrls } = collapseProductUrls(discovered, existing.map((e) => e.normalizedUrl));
    const checked = await Promise.all(
      uniqueDiscovered.slice(0, 40).map(async (p) => ({ ...p, allowed: await allowedByRobots(p.url).catch(() => true) }))
    );

    // Same behaviour as first-run: if nothing is watched yet, start watching the sensible set.
    const autoWatched: { url: string; category: string }[] = [];
    if (have.size === 0 && checked.length > 0) {
      const allowedUrls = new Set(checked.filter((p) => p.allowed).map((p) => p.url));
      const picks = pickSensiblePages(checked.filter((p) => p.allowed), normalizeUrl(competitor.url)).filter((p) => allowedUrls.has(p.url) || p.category === "homepage");
      for (const pick of picks) {
        const [page] = await db.insert(schema.monitoredPages).values({
          workspaceId: workspace.id, competitorId: id, url: pick.url, normalizedUrl: normalizeUrl(pick.url),
          category: pick.category as typeof schema.monitoredPages.$inferInsert.category,
          frequency: pick.category === "changelog" ? "weekly" : "daily",
          status: "pending", nextCrawlAt: new Date(), discoveredAutomatically: true,
        }).onConflictDoNothing({ target: [schema.monitoredPages.competitorId, schema.monitoredPages.normalizedUrl] }).returning();
        if (page) {
          have.add(page.normalizedUrl);
          autoWatched.push(pick);
          await enqueue("crawl_page", { pageId: page.id, workspaceId: workspace.id }, { priority: pick.category === "pricing" ? 1 : 5 });
        }
      }
    }
    const pages = checked.map((p) => ({ ...p, alreadyMonitored: have.has(p.url) }));
    return NextResponse.json({ pages, autoWatched, duplicatesHidden: duplicateUrls.length });
  } catch (e) {
    return handleApiError(e);
  }
}
