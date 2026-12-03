import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { handleApiError, parseBody, requireApiContext, ApiError } from "@/lib/api";
import { fetchSiteMetadata } from "@/lib/metadata";
import { domainOf, normalizeUrl } from "@/lib/url";
import { validateOutboundUrl } from "@/lib/ssrf";
import { discoverPages } from "@/lib/crawler/discover";
import { pickSensiblePages } from "@/lib/crawler/pick";
import { allowedByRobots } from "@/lib/crawler/robots";
import { enqueue } from "@/lib/queue";
import { logger } from "@/lib/logger";

const schema_ = z.object({ url: z.url() });

/** One-URL first run: create the competitor, discover the sensible pages,
 * watch them with sane defaults, and queue the first captures. */
export async function POST(req: Request) {
  try {
    const { workspace, session } = await requireApiContext();
    const body = await parseBody(req, schema_);
    let url: string;
    try {
      url = validateOutboundUrl(body.url).toString();
    } catch {
      throw new ApiError(400, "Invalid or unsupported URL (http/https public sites only)");
    }
    const domain = domainOf(url);
    const db = getDb();

    const existing = await db.select().from(schema.competitors)
      .where(eq(schema.competitors.workspaceId, workspace.id));

    // Canonicalize apex<->www redirects up front: the competitor, its pages
    // and dedupe all key off the domain the site actually answers on.
    let canonicalUrl = url;
    try {
      const { safeFetch } = await import("@/lib/ssrf");
      const res = await safeFetch(url, { maxBytes: 64 * 1024, timeoutMs: 10000 });
      if (res.status < 400 && res.finalUrl) canonicalUrl = new URL(res.finalUrl).origin + new URL(res.finalUrl).pathname.replace(/\/$/, "");
    } catch { /* keep the typed URL */ }
    const canonicalDomain = domainOf(canonicalUrl);
    const dupe = existing.find((c) => c.domain === canonicalDomain && !c.archivedAt);
    if (dupe) return NextResponse.json({ competitor: dupe, pages: [], alreadyExists: true });

    let meta = { name: null as string | null, description: null as string | null, faviconUrl: null as string | null };
    try { meta = await fetchSiteMetadata(canonicalUrl); } catch { /* best-effort */ }

    const [competitor] = await db.insert(schema.competitors).values({
      workspaceId: workspace.id, url: canonicalUrl, domain: canonicalDomain,
      name: meta.name || canonicalDomain, description: meta.description, faviconUrl: meta.faviconUrl,
      importance: "medium",
    }).returning();

    // discover and pick the sensible pages: pricing, features/products, changelog, homepage
    const discovered = await discoverPages(canonicalUrl).catch((e) => { logger.warn({ err: String(e) }, "discovery failed"); return []; });
    type PageCategory = typeof schema.monitoredPages.$inferInsert.category;
    const picks = pickSensiblePages(discovered, normalizeUrl(canonicalUrl)) as { url: string; category: PageCategory }[];

    const added = [];
    for (const pick of picks.slice(0, 6)) {
      const allowed = await allowedByRobots(pick.url).catch(() => true);
      if (!allowed) continue;
      const [page] = await db.insert(schema.monitoredPages).values({
        workspaceId: workspace.id, competitorId: competitor.id,
        url: pick.url, normalizedUrl: normalizeUrl(pick.url), category: pick.category,
        frequency: pick.category === "changelog" ? "weekly" : "daily",
        status: "pending", nextCrawlAt: new Date(), discoveredAutomatically: true,
      }).returning();
      await enqueue("crawl_page", { pageId: page.id, workspaceId: workspace.id }, { priority: pick.category === "pricing" ? 1 : 5 });
      added.push({ id: page.id, url: page.url, category: page.category });
    }

    await db.insert(schema.auditLogs).values({
      workspaceId: workspace.id, userId: session.user.id,
      action: "competitor.quick_add", targetType: "competitor", targetId: competitor.id,
      detail: { url, pagesAdded: added.length },
    });

    return NextResponse.json({ competitor, pages: added }, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
