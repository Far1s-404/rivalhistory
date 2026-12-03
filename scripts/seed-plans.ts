/**
 * Seeds the plan_definition table with the built-in plan catalog.
 * Idempotent upsert, safe for production: plan definitions are product
 * config, not demo data. Runs automatically at the end of migrate.ts.
 */
export async function seedPlans(): Promise<number> {
  const { getDb, schema } = await import("@/db/client");
  const { DEFAULT_PLANS } = await import("@/lib/plans");
  const db = getDb();
  for (const p of DEFAULT_PLANS) {
    await db
      .insert(schema.planDefinitions)
      .values(p)
      .onConflictDoUpdate({
        target: schema.planDefinitions.id,
        set: {
          name: p.name,
          priceMonthlyUsd: p.priceMonthlyUsd,
          maxCompetitors: p.maxCompetitors,
          maxPages: p.maxPages,
          minFrequency: p.minFrequency,
          historyDays: p.historyDays,
          features: p.features,
          sortOrder: p.sortOrder,
        },
      });
  }
  return DEFAULT_PLANS.length;
}

// Run directly: npx tsx scripts/seed-plans.ts
async function main() {
  const n = await seedPlans();
  const { DEFAULT_PLANS } = await import("@/lib/plans");
  console.log(`Seeded ${n} plan definitions: ${DEFAULT_PLANS.map((p) => p.id).join(", ")}`);
}
if (process.argv[1] && process.argv[1].endsWith("seed-plans.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
