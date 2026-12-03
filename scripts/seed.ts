/**
 * DEV-ONLY seed data for local testing. Clearly labeled, never for production.
 * Refuses to run when DATABASE_URL is set (i.e. any real deployment).
 * Creates a demo workspace with a competitor and two snapshots showing a
 * pricing change, so the Time Machine has something to show immediately.
 * All demo names carry the [DEMO] prefix.
 */
import crypto from "node:crypto";

if (process.env.DATABASE_URL) {
  console.error("seed:dev is for local development only (DATABASE_URL is set). Refusing.");
  process.exit(1);
}

const { getDb, schema } = await import("@/db/client");
const { extractContent } = await import("@/lib/crawler/extract");

const db = getDb();

const DEMO_TAG = "[DEMO]";
const userId = "demo-user";
const email = "demo@seed.local";

const existing = await db.select().from(schema.users).limit(1);
if (existing.length > 0 && !existing.some((u) => u.email === email)) {
  console.error("Database already has real users. Seed only runs on an empty dev database.");
  process.exit(1);
}

await db.insert(schema.users).values({ id: userId, name: "Demo User", email }).onConflictDoNothing();
let ws = (await db.select().from(schema.workspaces).limit(1))[0];
if (!ws) {
  [ws] = await db.insert(schema.workspaces).values({ name: `${DEMO_TAG} Workspace`, slug: "demo", createdBy: userId }).returning();
  await db.insert(schema.workspaceMembers).values({ workspaceId: ws.id, userId, role: "owner" });
}
let comp = (await db.select().from(schema.competitors).limit(1))[0];
if (!comp) {
  [comp] = await db.insert(schema.competitors).values({
    workspaceId: ws.id, name: `${DEMO_TAG} Acme SaaS`, domain: "demo-acme.local",
    url: "https://demo-acme.local/", description: "Seed data for local testing only.", importance: "high",
  }).returning();
}
let page = (await db.select().from(schema.monitoredPages).limit(1))[0];
if (!page) {
  [page] = await db.insert(schema.monitoredPages).values({
    workspaceId: ws.id, competitorId: comp.id, url: "https://demo-acme.local/pricing",
    normalizedUrl: "https://demo-acme.local/pricing", category: "pricing", status: "active", frequency: "daily",
  }).returning();
}

const mk = (price: string, h1: string) => {
  const html = `<html><head><title>Acme</title></head><body><h1>${h1}</h1><p>Pro plan: ${price}</p><p>Team collaboration for everyone.</p></body></html>`;
  return extractContent(html, page!.url);
};
const hash = (c: { normalizedDom: string; visibleText: string }) =>
  crypto.createHash("sha256").update(c.normalizedDom + "\n" + c.visibleText).digest("hex");

const existingSnaps = await db.select().from(schema.snapshots).limit(1);
if (existingSnaps.length === 0) {
  const c1 = mk("$29/month", "Ship faster");
  const c2 = mk("$39/month", "Ship smarter");
  const [s1] = await db.insert(schema.snapshots).values({
    workspaceId: ws.id, pageId: page.id, httpStatus: 200, method: "http", title: c1.title,
    headings: c1.headings, links: c1.links, visibleText: c1.visibleText, normalizedDom: c1.normalizedDom,
    contentHash: hash(c1), textHash: "seed1", wordCount: c1.wordCount, capturedAt: new Date(Date.now() - 86400000),
  }).returning();
  const [s2] = await db.insert(schema.snapshots).values({
    workspaceId: ws.id, pageId: page.id, httpStatus: 200, method: "http", title: c2.title,
    headings: c2.headings, links: c2.links, visibleText: c2.visibleText, normalizedDom: c2.normalizedDom,
    contentHash: hash(c2), textHash: "seed2", wordCount: c2.wordCount,
  }).returning();
  await db.insert(schema.detectedChanges).values({
    workspaceId: ws.id, pageId: page.id, previousSnapshotId: s1.id, newSnapshotId: s2.id,
    changeType: "modified", category: "pricing", importanceScore: 85, confidenceScore: 0.7,
    summary: `Pricing text changed: "Pro plan: $29/month" -> "Pro plan: $39/month"`,
    previousValue: "Pro plan: $29/month", newValue: "Pro plan: $39/month",
  });
  console.log("Seeded demo data ([DEMO]-labeled, local dev only).");
} else {
  console.log("Snapshots already exist, seed skipped.");
}
process.exit(0);
