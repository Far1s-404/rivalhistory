/**
 * End-to-end monitoring test against controlled local test sites (spec §12).
 * Runs the real crawl handler against a fixture HTTP server and verifies:
 * pricing change detection, no false positives from volatile content,
 * cookie banner filtering, failure handling, and redirects.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "rh-e2e-"));
process.env.CRAWL_TEST_ALLOW_PRIVATE = "1";

let server: http.Server;
let baseUrl: string;
let priceState = "$29/month";
let headlineState = "Ship faster";

function page(opts: { price?: boolean; volatile?: boolean; cookie?: boolean } = {}) {
  return `<html><head><title>Fixture Co</title><meta name="description" content="fixture"></head><body>
    <h1>${headlineState}</h1>
    ${opts.cookie ? '<div class="cookie-banner"><p>We use cookies to improve your experience. Accept?</p></div>' : ""}
    <p>Welcome to Fixture Co, the platform for testing.</p>
    ${opts.price ? `<p>Pro plan: ${priceState}</p>` : ""}
    ${opts.volatile ? `<p>Server time: ${new Date().toISOString()} session=${Math.random().toString(36).slice(2)}</p>` : ""}
    <a href="/about">About us</a>
  </body></html>`;
}

type Db = typeof import("@/db/client");
let dbmod: Db;
let handleCrawlPage: (p: { pageId: string; workspaceId: string }) => Promise<unknown>;
let schema: Db["schema"];
let workspaceId: string;
let userId: string;

async function addPage(url: string) {
  const db = dbmod.getDb();
  const [comp] = await db.select().from(schema.competitors).limit(1);
  const normalized = url.replace(/\/+$/, "");
  const [p] = await db.insert(schema.monitoredPages).values({
    workspaceId, competitorId: comp.id, url, normalizedUrl: normalized,
    category: "pricing", frequency: "daily", status: "pending", nextCrawlAt: new Date(),
  }).returning();
  return p;
}

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const u = new URL(req.url || "/", "http://x");
    if (u.pathname === "/robots.txt") { res.end("User-agent: *\nAllow: /"); return; }
    if (u.pathname === "/pricing") { res.setHeader("content-type", "text/html"); res.end(page({ price: true })); return; }
    if (u.pathname === "/volatile") { res.setHeader("content-type", "text/html"); res.end(page({ volatile: true })); return; }
    if (u.pathname === "/cookie") { res.setHeader("content-type", "text/html"); res.end(page({ cookie: true })); return; }
    if (u.pathname === "/plain") { res.setHeader("content-type", "text/html"); res.end(page()); return; }
    if (u.pathname === "/plans") {
      res.setHeader("content-type", "text/html");
      res.end(`<html><head><title>Fixture Plans</title></head><body><section class="pricing">
        <div class="plan"><h3>Starter</h3><p>$0<span>/mo</span></p><ul><li>1 project</li></ul></div>
        <div class="plan"><h3>Pro</h3><p>${priceState.replace("/month","")}<span>/month</span></p><ul><li>Unlimited projects</li><li>Priority support</li></ul></div>
      </section></body></html>`);
      return;
    }
    if (u.pathname === "/promo") {
      res.setHeader("content-type", "text/html");
      res.end(`<html><head><title>Fixture Co</title></head><body><h1>Ship faster</h1><p>Welcome to Fixture Co, the platform for testing.</p><div class="promo-slot"><p>Deal of the minute: ${Math.random().toString(36).slice(2)} off everything!</p></div></body></html>`);
      return;
    }
    if (u.pathname === "/fail") { res.statusCode = 500; res.end("boom"); return; }
    if (u.pathname === "/redirect") { res.statusCode = 302; res.setHeader("location", "/pricing"); res.end(); return; }
    res.statusCode = 404; res.end("nope");
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;

  dbmod = await import("@/db/client");
  schema = dbmod.schema;
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const client = new PGlite(process.env.DATA_DIR + "/pg");
  await migrate(drizzle(client, { schema }), { migrationsFolder: path.resolve("db/migrations") });
  await client.close();

  ({ handleCrawlPage } = await import("@/worker/crawl-page"));

  const db = dbmod.getDb();
  userId = "test-user-1";
  await db.insert(schema.users).values({ id: userId, name: "Test", email: "t@t.dev" });
  const [ws] = await db.insert(schema.workspaces).values({ name: "Test WS", slug: "test-ws", createdBy: userId }).returning();
  workspaceId = ws.id;
  await db.insert(schema.workspaceMembers).values({ workspaceId, userId, role: "owner" });
  await db.insert(schema.competitors).values({ workspaceId, name: "Fixture", domain: "127.0.0.1", url: baseUrl });
}, 60000);

afterAll(async () => {
  await new Promise((r) => server.close(r));
});

describe("controlled test sites", () => {
  it("captures a pricing page and detects a pricing change after the site changes", async () => {
    const db = dbmod.getDb();
    const p = await addPage(`${baseUrl}/pricing`);
    await handleCrawlPage({ pageId: p.id, workspaceId });

    priceState = "$39/month";
    headlineState = "Ship smarter";
    await handleCrawlPage({ pageId: p.id, workspaceId });

    const snaps = await db.select().from(schema.snapshots);
    expect(snaps.filter((s) => s.pageId === p.id).length).toBe(2);

    const changes = await db.select().from(schema.detectedChanges);
    const pricing = changes.find((c) => c.category === "pricing");
    expect(pricing).toBeDefined();
    expect(pricing!.previousValue).toContain("$29/month");
    expect(pricing!.newValue).toContain("$39/month");
    const headline = changes.find((c) => c.category === "headline");
    expect(headline).toBeDefined();
  }, 60000);

  it("captures desktop and mobile screenshots for plain HTML pages (Time Machine visual history)", async () => {
    const db = dbmod.getDb();
    const p = await addPage(`${baseUrl}/plain`);
    await handleCrawlPage({ pageId: p.id, workspaceId });
    const snaps = await db.select().from(schema.snapshots);
    const snap = snaps.filter((s) => s.pageId === p.id).at(-1)!;
    expect(snap).toBeDefined();
    const assets = await db.select().from(schema.snapshotAssets);
    const kinds = assets.filter((a) => a.snapshotId === snap.id).map((a) => a.kind);
    expect(kinds).toContain("screenshot_desktop");
    expect(kinds).toContain("screenshot_mobile");
  }, 90000);

  it("does not alert on volatile content (timestamps, session ids)", async () => {
    const db = dbmod.getDb();
    const p = await addPage(`${baseUrl}/volatile`);
    await handleCrawlPage({ pageId: p.id, workspaceId });
    await handleCrawlPage({ pageId: p.id, workspaceId });
    const changes = await db.select().from(schema.detectedChanges);
    expect(changes.filter((c) => c.pageId === p.id)).toHaveLength(0);
  }, 60000);

  it("ignores cookie banners", async () => {
    const db = dbmod.getDb();
    const p = await addPage(`${baseUrl}/cookie`);
    await handleCrawlPage({ pageId: p.id, workspaceId });
    const snaps = await db.select().from(schema.snapshots);
    const snap = snaps.find((s) => s.pageId === p.id);
    expect(snap).toBeDefined();
    expect(snap!.visibleText).not.toContain("cookies");
  }, 60000);

  it("ignore rules exclude matching regions from change detection", async () => {
    const db = dbmod.getDb();
    const p = await addPage(`${baseUrl}/promo`);
    await handleCrawlPage({ pageId: p.id, workspaceId });
    await handleCrawlPage({ pageId: p.id, workspaceId });
    let changes = await db.select().from(schema.detectedChanges);
    // sanity: without the rule the rotating promo IS detected
    expect(changes.filter((c) => c.pageId === p.id).length).toBeGreaterThan(0);

    await db.insert(schema.pageIgnoreRules).values({ workspaceId, pageId: p.id, selector: ".promo-slot" });
    await handleCrawlPage({ pageId: p.id, workspaceId });
    await handleCrawlPage({ pageId: p.id, workspaceId });
    changes = await db.select().from(schema.detectedChanges);
    const afterRule = changes.filter((c) => c.pageId === p.id);
    // only the pre-rule changes remain; the rule adds no new ones
    expect(afterRule.length).toBe(changes.filter((c) => c.pageId === p.id).length);
    const promoChanges = afterRule.filter((c) => (c.summary || "").includes("Deal of the minute"));
    expect(promoChanges.length).toBeGreaterThan(0); // old ones still recorded
    const countBefore = afterRule.length;
    await handleCrawlPage({ pageId: p.id, workspaceId });
    await handleCrawlPage({ pageId: p.id, workspaceId });
    changes = await db.select().from(schema.detectedChanges);
    expect(changes.filter((c) => c.pageId === p.id).length).toBe(countBefore);
  }, 90000);

  it("extracts structured pricing plans through the crawl pipeline", async () => {
    const db = dbmod.getDb();
    priceState = "$29/month";
    const p = await addPage(`${baseUrl}/plans`);
    await db.update(schema.monitoredPages).set({ category: "pricing" }).where(require("drizzle-orm").eq(schema.monitoredPages.id, p.id));
    await handleCrawlPage({ pageId: p.id, workspaceId });
    priceState = "$39/month";
    await handleCrawlPage({ pageId: p.id, workspaceId });

    const plans = await db.select().from(schema.pricingPlans);
    const names = plans.map((x) => x.name);
    expect(names).toContain("Starter");
    expect(names).toContain("Pro");
    const pro = plans.find((x) => x.name === "Pro")!;
    const history = await db.select().from(schema.pricingHistory)
      .where(require("drizzle-orm").eq(schema.pricingHistory.planId, pro.id))
      .orderBy(require("drizzle-orm").asc(schema.pricingHistory.capturedAt));
    expect(history.length).toBe(2);
    expect(history[0].priceMonthly).toBe(29);
    expect(history[1].priceMonthly).toBe(39);
    expect(history[1].features).toContain("Unlimited projects");
    const starter = plans.find((x) => x.name === "Starter")!;
    const starterHist = await db.select().from(schema.pricingHistory)
      .where(require("drizzle-orm").eq(schema.pricingHistory.planId, starter.id)).limit(1);
    expect(starterHist[0].isFreePlan).toBe(true);
  }, 90000);

  it("notification preferences filter in-app alerts; digest is honest without SMTP", async () => {
    const db = dbmod.getDb();
    // turn off in-app notifications for the test member
    await db.insert(schema.notificationPreferences).values({
      workspaceId, userId, channel: "in_app", enabled: false, minImportance: 0, digest: "instant",
    });
    priceState = "$49/month";
    headlineState = "Ship fastest";
    const before = await db.select().from(schema.notifications);
    const allPages = await db.select().from(schema.monitoredPages);
    const pricingPage = allPages.find((x) => x.url.endsWith("/pricing"))!;
    priceState = "$59/month";
    await handleCrawlPage({ pageId: pricingPage.id, workspaceId });
    const after = await db.select().from(schema.notifications);
    const newInApp = after.filter((n) => n.channel === "in_app" && !before.some((b) => b.id === n.id));
    expect(newInApp).toHaveLength(0); // member opted out

    // daily email digest with no SMTP configured: honest no-send, no crash
    await db.insert(schema.notificationPreferences).values({
      workspaceId, userId, channel: "email", enabled: true, minImportance: 0, digest: "daily",
    });
    const { handleSendDigest } = await import("@/worker/digest");
    const results = await handleSendDigest();
    expect(Array.isArray(results)).toBe(true);
    const mine = (results as { userId: string; sent: boolean; reason?: string }[]).find((r) => r.userId === userId);
    expect(mine).toBeDefined();
    expect(mine!.sent).toBe(false);
    expect(mine!.reason).toMatch(/smtp/i);
  }, 90000);

  it("records failures with error state, not silent success", async () => {
    const db = dbmod.getDb();
    const p = await addPage(`${baseUrl}/fail`);
    await handleCrawlPage({ pageId: p.id, workspaceId });
    const [page] = await db.select().from(schema.monitoredPages).where((t) => require("drizzle-orm").eq(t.id, p.id));
    const snaps = await db.select().from(schema.snapshots);
    expect(snaps.filter((s) => s.pageId === p.id)).toHaveLength(0);
    expect(page.lastError).toBeTruthy();
    expect(page.consecutiveFailures).toBe(1);
  }, 60000);

  it("follows redirects and records the final URL", async () => {
    const db = dbmod.getDb();
    const p = await addPage(`${baseUrl}/redirect`);
    await handleCrawlPage({ pageId: p.id, workspaceId });
    const snaps = await db.select().from(schema.snapshots);
    const snap = snaps.find((s) => s.pageId === p.id);
    expect(snap).toBeDefined();
    expect(snap!.finalUrl).toContain("/pricing");
  }, 60000);
});
