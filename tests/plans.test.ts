import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "rh-plans-"));

type Plans = typeof import("@/lib/plans");
type Seed = typeof import("@/scripts/seed-plans");
type Db = typeof import("@/db/client");
let plans: Plans;
let seedPlans: Seed["seedPlans"];
let dbmod: Db;

beforeAll(async () => {
  dbmod = await import("@/db/client");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const client = new PGlite(process.env.DATA_DIR + "/pg");
  await migrate(drizzle(client, { schema: dbmod.schema }), { migrationsFolder: path.resolve("db/migrations") });
  await client.close();
  plans = await import("@/lib/plans");
  ({ seedPlans } = await import("@/scripts/seed-plans"));
}, 60000);

describe("plan catalog", () => {
  it("ships a free plan plus paid tiers with a 14-day growth trial", () => {
    const free = plans.DEFAULT_PLANS.find((p) => p.id === "free");
    const growth = plans.DEFAULT_PLANS.find((p) => p.id === "growth");
    expect(free?.priceMonthlyUsd).toBe(0);
    expect(growth?.features.join(" ")).toContain("14-day");
    expect(plans.DEFAULT_PLANS.length).toBeGreaterThanOrEqual(2);
  });

  it("falls back to built-in plans when the table is empty", async () => {
    const list = await plans.getPlans();
    expect(list.map((p) => p.id)).toEqual(plans.DEFAULT_PLANS.map((p) => p.id));
  });

  it("seeds the plan_definition table idempotently", async () => {
    const n1 = await seedPlans();
    const n2 = await seedPlans();
    expect(n1).toBe(n2);
    const rows = await dbmod.getDb().select().from(dbmod.schema.planDefinitions);
    expect(rows.length).toBe(plans.DEFAULT_PLANS.length);
    const list = await plans.getPlans();
    expect(list.find((p) => p.id === "growth")?.priceMonthlyUsd).toBe(49);
  });

  it("database values win over the fallback once seeded", async () => {
    const db = dbmod.getDb();
    await db
      .insert(dbmod.schema.planDefinitions)
      .values({ ...plans.DEFAULT_PLANS[0], name: "Free (custom)" })
      .onConflictDoUpdate({ target: dbmod.schema.planDefinitions.id, set: { name: "Free (custom)" } });
    const list = await plans.getPlans();
    expect(list.find((p) => p.id === "free")?.name).toBe("Free (custom)");
  });
});
