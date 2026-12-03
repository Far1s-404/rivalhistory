import { getDb, schema } from "@/db/client";
import { handleCrawlPage } from "@/worker/crawl-page";
import { eq } from "drizzle-orm";
async function main() {
  const db = getDb();
  await db.insert(schema.users).values({ id: "u1", name: "T", email: "t@t.dev" });
  const [ws] = await db.insert(schema.workspaces).values({ name: "W", slug: "w", createdBy: "u1" }).returning();
  await db.insert(schema.workspaceMembers).values({ workspaceId: ws.id, userId: "u1", role: "owner" });
  const [c] = await db.insert(schema.competitors).values({ workspaceId: ws.id, name: "Mavin", domain: "www.mavin-wear.com", url: "https://www.mavin-wear.com" }).returning();
  for (const s of ["rival-slim-tee", "rival-slim-tee-2", "rival-slim-tee-3", "essential-hoodie"]) {
    const url = `https://www.mavin-wear.com/products/${s}`;
    const [p] = await db.insert(schema.monitoredPages).values({ workspaceId: ws.id, competitorId: c.id, url, normalizedUrl: url, category: "products", status: "active", nextCrawlAt: new Date() }).returning();
    try { await handleCrawlPage({ pageId: p.id, workspaceId: ws.id }); } catch (e) { console.log(s, "THREW", String(e).slice(0, 200)); }
    const [r] = await db.select().from(schema.monitoredPages).where(eq(schema.monitoredPages.id, p.id));
    console.log(s, "status", r.status, "http", r.lastHttpStatus, "err", r.lastError, "fails", r.consecutiveFailures, "js", r.requiresJs);
  }
  const plans = await db.select().from(schema.pricingPlans);
  console.log("plans", plans.map((p) => p.name));
}
main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
