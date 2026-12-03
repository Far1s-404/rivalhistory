import { getDb, schema } from "@/db/client";
import { asc } from "drizzle-orm";

export type PlanDefinition = {
  id: string;
  name: string;
  priceMonthlyUsd: number;
  maxCompetitors: number;
  maxPages: number;
  minFrequency: "hourly" | "every_6_hours" | "every_12_hours" | "daily" | "weekly";
  historyDays: number;
  features: string[];
  sortOrder: number;
};

/**
 * Built-in plan catalog. These are config, not product decisions: every value
 * is changeable by editing the plan_definition rows (or this fallback) later.
 * Approved shape Dec 3: a Free plan plus paid tiers with a 14-day Growth trial.
 */
export const DEFAULT_PLANS: PlanDefinition[] = [
  {
    id: "free",
    name: "Free",
    priceMonthlyUsd: 0,
    maxCompetitors: 1,
    maxPages: 5,
    minFrequency: "weekly",
    historyDays: 30,
    features: ["1 competitor", "5 pages we watch", "Weekly captures", "30 days of versions"],
    sortOrder: 0,
  },
  {
    id: "starter",
    name: "Starter",
    priceMonthlyUsd: 19,
    maxCompetitors: 3,
    maxPages: 30,
    minFrequency: "daily",
    historyDays: 90,
    features: ["3 competitors", "30 pages we watch", "Daily captures", "90 days of versions", "Email notifications"],
    sortOrder: 1,
  },
  {
    id: "growth",
    name: "Growth",
    priceMonthlyUsd: 49,
    maxCompetitors: 10,
    maxPages: 150,
    minFrequency: "daily",
    historyDays: 365,
    features: ["10 competitors", "150 pages we watch", "Daily captures", "1 year of versions", "AI assistant + reports", "Market radar", "14-day free trial"],
    sortOrder: 2,
  },
  {
    id: "agency",
    name: "Agency",
    priceMonthlyUsd: 149,
    maxCompetitors: 30,
    maxPages: 500,
    minFrequency: "hourly",
    historyDays: 730,
    features: ["30 competitors", "500 pages we watch", "Hourly captures", "2 years of versions", "Everything in Growth", "Priority support"],
    sortOrder: 3,
  },
];

/** Plans from the database when seeded, otherwise the built-in defaults. */
export async function getPlans(): Promise<PlanDefinition[]> {
  try {
    const db = getDb();
    const rows = await db.select().from(schema.planDefinitions).orderBy(asc(schema.planDefinitions.sortOrder));
    if (rows.length === 0) return DEFAULT_PLANS;
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      priceMonthlyUsd: r.priceMonthlyUsd,
      maxCompetitors: r.maxCompetitors,
      maxPages: r.maxPages,
      minFrequency: r.minFrequency,
      historyDays: r.historyDays,
      features: r.features ?? [],
      sortOrder: r.sortOrder,
    }));
  } catch {
    // Table missing (pre-migration) or DB hiccup: never break the app over plan config.
    return DEFAULT_PLANS;
  }
}

export async function getPlan(id: string): Promise<PlanDefinition> {
  const plans = await getPlans();
  return plans.find((p) => p.id === id) ?? plans[0] ?? DEFAULT_PLANS[0];
}
