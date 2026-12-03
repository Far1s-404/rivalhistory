import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { handleApiError, requireApiContext, ApiError } from "@/lib/api";

/** Lightweight status for first-run polling: pages, capture progress, product count. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { workspace } = await requireApiContext();
    const db = getDb();
    const [competitor] = await db.select().from(schema.competitors)
      .where(and(eq(schema.competitors.id, id), eq(schema.competitors.workspaceId, workspace.id))).limit(1);
    if (!competitor) throw new ApiError(404, "Competitor not found");

    const pages = await db.select().from(schema.monitoredPages).where(eq(schema.monitoredPages.competitorId, id));
    const withCounts = await Promise.all(pages.map(async (p) => {
      const snaps = await db.select({ id: schema.snapshots.id }).from(schema.snapshots).where(eq(schema.snapshots.pageId, p.id));
      return { id: p.id, url: p.url, category: p.category, status: p.status, lastCrawledAt: p.lastCrawledAt, lastError: p.lastError, snapshots: snaps.length };
    }));
    const plans = await db.select({ id: schema.pricingPlans.id }).from(schema.pricingPlans).where(eq(schema.pricingPlans.competitorId, id));

    return NextResponse.json({
      competitor: { id: competitor.id, name: competitor.name },
      pages: withCounts,
      capturesDone: withCounts.filter((p) => p.snapshots > 0).length,
      capturesTotal: withCounts.length,
      products: plans.length,
    });
  } catch (e) {
    return handleApiError(e);
  }
}
