/** Applies drizzle migrations to the configured database. */
import path from "node:path";
import { env } from "@/lib/env";

async function main() {
  const migrationsFolder = path.resolve("db/migrations");
  if (env.databaseUrl) {
    const postgres = (await import("postgres")).default;
    const { drizzle } = await import("drizzle-orm/postgres-js");
    const { migrate } = await import("drizzle-orm/postgres-js/migrator");
    const sql = postgres(env.databaseUrl, { max: 1 });
    await migrate(drizzle(sql), { migrationsFolder });
    await sql.end();
  } else {
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    const dir = path.resolve(env.dataDir, "pg"); (await import("node:fs")).mkdirSync(dir, { recursive: true }); const client = new PGlite(dir);
    await migrate(drizzle(client), { migrationsFolder });
    await client.close();
  }
  console.log("Migrations applied.");
  // Plan definitions are product config: keep the catalog present after every migrate.
  const { seedPlans } = await import("./seed-plans");
  const n = await seedPlans();
  console.log(`Plan definitions seeded (${n}).`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
