import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { handleApiError, requireApiContext } from "@/lib/api";

/** Products & pricing catalog: every plan found per competitor, with its latest
 * captured state, the page and capture it came from, and honest availability. */
export async function GET(req: Request) {
  try {
    const { workspace } = await requireApiContext();
    const competitorId = new URL(req.url).searchParams.get("competitorId");
    const db = getDb();

    const comps = await db.select().from(schema.competitors)
      .where(and(eq(schema.competitors.workspaceId, workspace.id)))
      .orderBy(schema.competitors.name);
    const filtered = competitorId ? comps.filter((c) => c.id === competitorId) : comps;

    const out = [];
    for (const comp of filtered) {
      const plans = await db.select().from(schema.pricingPlans)
        .where(eq(schema.pricingPlans.competitorId, comp.id))
        .orderBy(schema.pricingPlans.name);
      const items = [];
      for (const plan of plans) {
        const [latest] = await db.select().from(schema.pricingHistory)
          .where(eq(schema.pricingHistory.planId, plan.id))
          .orderBy(desc(schema.pricingHistory.capturedAt)).limit(1);
        let source: { pageUrl: string | null; snapshotId: string | null; capturedAt: Date | null } = { pageUrl: null, snapshotId: null, capturedAt: null };
        if (latest) {
          const [snap] = await db.select({ id: schema.snapshots.id, pageId: schema.snapshots.pageId, capturedAt: schema.snapshots.capturedAt })
            .from(schema.snapshots).where(eq(schema.snapshots.id, latest.snapshotId)).limit(1);
          let pageUrl: string | null = null;
          if (snap) {
            const [pg] = await db.select({ url: schema.monitoredPages.url }).from(schema.monitoredPages).where(eq(schema.monitoredPages.id, snap.pageId)).limit(1);
            pageUrl = pg?.url ?? null;
          }
          source = { pageUrl, snapshotId: snap?.id ?? null, capturedAt: snap?.capturedAt ?? null };
        }
        const priceKnown = latest ? (latest.isFreePlan || latest.priceMonthly !== null || latest.priceAnnual !== null) : false;
        items.push({
          id: plan.id,
          name: plan.name,
          status: plan.isCurrent ? "current" : "removed",
          latest: latest ? {
            priceMonthly: latest.priceMonthly,
            priceAnnual: latest.priceAnnual,
            currency: latest.currency,
            interval: latest.interval,
            isFreePlan: latest.isFreePlan,
            hasFreeTrial: latest.hasFreeTrial,
            features: latest.features,
            capturedAt: latest.capturedAt,
          } : null,
          // honest gap: we found the plan but no readable price (contact sales, image-only, marketplace)
          pricingUnavailable: latest ? !priceKnown : true,
          source,
        });
      }
      out.push({ competitor: { id: comp.id, name: comp.name, url: comp.url }, products: items });
    }
    return NextResponse.json({ competitors: out });
  } catch (e) {
    return handleApiError(e);
  }
}
