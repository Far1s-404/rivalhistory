import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { handleApiError, requireApiContext } from "@/lib/api";
import { normalizePlanName } from "@/lib/pricing/diff";

/** Cross-competitor comparison: plans with matching names across competitors
 * line up in one row; unmatched plans are listed per competitor. */
export async function GET() {
  try {
    const { workspace } = await requireApiContext();
    const db = getDb();
    const comps = await db.select().from(schema.competitors)
      .where(eq(schema.competitors.workspaceId, workspace.id))
      .orderBy(schema.competitors.name);

    interface Cell {
      competitorId: string; competitorName: string; planName: string;
      priceMonthly: number | null; priceAnnual: number | null; currency: string | null;
      interval: string | null; isFreePlan: boolean; hasFreeTrial: boolean | null;
      features: string[]; pricingUnavailable: boolean; capturedAt: Date | null;
    }
    const cells: Cell[] = [];
    for (const comp of comps) {
      const plans = await db.select().from(schema.pricingPlans)
        .where(eq(schema.pricingPlans.competitorId, comp.id));
      for (const plan of plans) {
        if (!plan.isCurrent) continue;
        const [latest] = await db.select().from(schema.pricingHistory)
          .where(eq(schema.pricingHistory.planId, plan.id))
          .orderBy(desc(schema.pricingHistory.capturedAt)).limit(1);
        cells.push({
          competitorId: comp.id, competitorName: comp.name, planName: plan.name,
          priceMonthly: latest?.priceMonthly ?? null, priceAnnual: latest?.priceAnnual ?? null,
          currency: latest?.currency ?? null, interval: latest?.interval ?? null,
          isFreePlan: latest?.isFreePlan ?? false, hasFreeTrial: latest?.hasFreeTrial ?? null,
          features: latest?.features ?? [],
          pricingUnavailable: latest ? !(latest.isFreePlan || latest.priceMonthly !== null || latest.priceAnnual !== null) : true,
          capturedAt: latest?.capturedAt ?? null,
        });
      }
    }

    // group by normalized plan name; a group with 2+ competitors is a shared row
    const groups = new Map<string, Cell[]>();
    for (const c of cells) {
      const key = normalizePlanName(c.planName);
      if (!key) continue;
      const arr = groups.get(key) ?? [];
      arr.push(c);
      groups.set(key, arr);
    }
    const shared = [...groups.entries()]
      .filter(([, arr]) => new Set(arr.map((c) => c.competitorId)).size > 1)
      .map(([key, arr]) => ({ key, label: arr[0].planName, cells: arr }));
    const sharedIds = new Set(shared.flatMap((g) => g.cells.map((c) => `${c.competitorId}:${c.planName}`)));
    const unique = cells.filter((c) => !sharedIds.has(`${c.competitorId}:${c.planName}`));

    return NextResponse.json({ competitors: comps.map((c) => ({ id: c.id, name: c.name })), shared, unique });
  } catch (e) {
    return handleApiError(e);
  }
}
