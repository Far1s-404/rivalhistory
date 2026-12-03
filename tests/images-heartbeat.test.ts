/** Product images (declared-only, stored thumbnails, per-version history, no re-download) and the weekly heartbeat. */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { and, eq } from "drizzle-orm";

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "rh-img-"));
process.env.CRAWL_TEST_ALLOW_PRIVATE = "1";

let server: http.Server;
let baseUrl: string;
let imgHits: Record<string, number> = {};
let currentImage = "/img/a.png";
let png: Record<string, Buffer> = {};

type Db = typeof import("@/db/client");
let dbmod: Db;
let schema: Db["schema"];
let workspaceId: string;
let competitorId: string;
let handleCrawlPage: (p: { pageId: string; workspaceId: string }) => Promise<unknown>;

async function addPage(url: string, category: "products" | "other") {
  const db = dbmod.getDb();
  const [p] = await db.insert(schema.monitoredPages).values({
    workspaceId, competitorId, url, normalizedUrl: url, category, frequency: "daily", status: "active", nextCrawlAt: new Date(),
  }).returning();
  return p;
}

beforeAll(async () => {
  for (const [name, color] of [["a", "#cc3333"], ["b", "#3333cc"]] as const) {
    png[name] = await sharp({ create: { width: 1200, height: 1500, channels: 3, background: color } }).png().toBuffer();
  }
  server = http.createServer((req, res) => {
    const u = new URL(req.url || "/", "http://x");
    if (u.pathname === "/robots.txt") { res.end("User-agent: *\nAllow: /"); return; }
    if (u.pathname.startsWith("/img/")) {
      imgHits[u.pathname] = (imgHits[u.pathname] ?? 0) + 1;
      res.setHeader("content-type", "image/png");
      res.end(png[u.pathname.includes("a.png") ? "a" : "b"]);
      return;
    }
    if (u.pathname === "/p/shirt") {
      res.setHeader("content-type", "text/html");
      res.end(`<html><head><title>Shirt</title><script type="application/ld+json">${JSON.stringify({
        "@context": "https://schema.org", "@type": "Product", name: "Linen Shirt", image: [currentImage],
        offers: { "@type": "Offer", price: "1200", priceCurrency: "EGP" },
      })}</script></head><body><h1>Linen Shirt</h1><p>Soft linen shirt for summer days, hand finished in Cairo.</p></body></html>`);
      return;
    }
    if (u.pathname === "/p/noimg") {
      res.setHeader("content-type", "text/html");
      res.end(`<html><head><title>Cap</title><script type="application/ld+json">${JSON.stringify({
        "@type": "Product", name: "Plain Cap", offers: { price: "300", priceCurrency: "EGP" },
      })}</script></head><body><h1>Plain Cap</h1><img src="/img/a.png"><p>A cap with a body image that the page does not declare.</p></body></html>`);
      return;
    }
    if (u.pathname === "/fail") { res.statusCode = 500; res.end("boom"); return; }
    res.statusCode = 404; res.end("nope");
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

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
  await db.insert(schema.users).values({ id: "u-img", name: "T", email: "img@t.dev" });
  const [ws] = await db.insert(schema.workspaces).values({ name: "Img WS", slug: "img-ws", createdBy: "u-img" }).returning();
  workspaceId = ws.id;
  await db.insert(schema.workspaceMembers).values({ workspaceId, userId: "u-img", role: "owner" });
  const [c] = await db.insert(schema.competitors).values({ workspaceId, name: "Mavin Fixture", domain: "127.0.0.1", url: baseUrl }).returning();
  competitorId = c.id;
}, 60000);

afterAll(async () => { await new Promise((r) => server.close(r)); });

describe("declared product images", () => {
  it("stores a small thumbnail with the capture, reuses it when the URL is unchanged, and keeps old versions", async () => {
    const db = dbmod.getDb();
    const p = await addPage(`${baseUrl}/p/shirt`, "products");
    await handleCrawlPage({ pageId: p.id, workspaceId });
    const [plan] = await db.select().from(schema.pricingPlans).where(eq(schema.pricingPlans.name, "Linen Shirt"));
    let hist = await db.select().from(schema.pricingHistory).where(eq(schema.pricingHistory.planId, plan.id));
    expect(hist).toHaveLength(1);
    expect(hist[0].imageUrl).toBe(`${baseUrl}/img/a.png`);
    expect(hist[0].thumbKey).toMatch(/^[0-9a-f-]+\/[a-f0-9]{64}\.webp$/);
    const { getAsset } = await import("@/lib/storage");
    const buf = (await getAsset(hist[0].thumbKey!))!;
    const meta = await sharp(buf).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.width!).toBeLessThanOrEqual(480);
    expect(buf.length).toBeLessThan(20_000);
    const added = await db.select().from(schema.productChanges).where(eq(schema.productChanges.planId, plan.id));
    expect(added[0].thumbKey).toBe(hist[0].thumbKey);

    // same page again (force a new snapshot by changing the body text)
    expect(imgHits["/img/a.png"]).toBe(1);
    await db.update(schema.monitoredPages).set({ status: "active" }).where(eq(schema.monitoredPages.id, p.id));
    await handleCrawlPage({ pageId: p.id, workspaceId });
    hist = await db.select().from(schema.pricingHistory).where(eq(schema.pricingHistory.planId, plan.id));
    expect(imgHits["/img/a.png"]).toBe(1); // not downloaded again

    // photo swap: new thumb for the new version, old version keeps its photo
    currentImage = "/img/b.png";
    const { resolveThumbnail } = await import("@/lib/images/thumb");
    const swapped = await resolveThumbnail(workspaceId, `${baseUrl}/img/b.png`, { imageUrl: `${baseUrl}/img/a.png`, thumbKey: hist[0].thumbKey });
    expect(swapped.reused).toBe(false);
    expect(swapped.thumbKey).not.toBe(hist[0].thumbKey);
    expect(imgHits["/img/b.png"]).toBe(1);
    const old = await db.select().from(schema.pricingHistory).where(eq(schema.pricingHistory.id, hist[0].id));
    expect(old[0].thumbKey).toBe(hist[0].thumbKey);
  }, 90000);

  it("never guesses: a page that declares no image gets no thumbnail", async () => {
    const db = dbmod.getDb();
    const p = await addPage(`${baseUrl}/p/noimg`, "products");
    await handleCrawlPage({ pageId: p.id, workspaceId });
    const [plan] = await db.select().from(schema.pricingPlans).where(eq(schema.pricingPlans.name, "Plain Cap"));
    const [h] = await db.select().from(schema.pricingHistory).where(eq(schema.pricingHistory.planId, plan.id));
    expect(h.imageUrl).toBeNull();
    expect(h.thumbKey).toBeNull();
  }, 60000);

  it("extracts JSON-LD image forms and og:image, resolving relative URLs", async () => {
    const { extractDeclaredImage } = await import("@/lib/pricing/structured");
    const ld = (img: unknown) => `<script type="application/ld+json">${JSON.stringify({ "@type": "Product", name: "x", image: img })}</script>`;
    expect(extractDeclaredImage(ld("/a.jpg"), "https://s.com/p/1")).toBe("https://s.com/a.jpg");
    expect(extractDeclaredImage(ld({ "@type": "ImageObject", url: "//cdn.s.com/b.jpg" }), "https://s.com/")).toBe("https://cdn.s.com/b.jpg");
    expect(extractDeclaredImage(ld([{ url: "https://c.com/c.jpg" }]), "https://s.com/")).toBe("https://c.com/c.jpg");
    expect(extractDeclaredImage('<meta property="og:image" content="/og.jpg">', "https://s.com/x")).toBe("https://s.com/og.jpg");
    expect(extractDeclaredImage('<img src="/body.jpg">', "https://s.com/")).toBeNull();
    expect(extractDeclaredImage(ld("javascript:alert(1)"), "https://s.com/")).toBeNull();
  });
});

describe("weekly heartbeat", () => {
  it("formats the plain 'nothing changed' heartbeat and reports failures honestly", async () => {
    const { formatSummary } = await import("@/lib/heartbeat");
    const base = { competitors: 3, pages: 12, checks: 84, failedChecks: 0, changeCount: 0, perCompetitor: [] };
    expect(formatSummary(base, "x").body).toBe("3 competitors, 12 pages, 84 checks this week. Nothing material changed.");
    const failed = formatSummary({ ...base, failedChecks: 6, perCompetitor: [{ name: "Mavin", checks: 20, failed: 6, changes: [], changeCount: 0 }] }, "x").body;
    expect(failed).toContain("6 of 84 checks failed (Mavin 6)");
    expect(failed).not.toContain("Nothing material changed");
    const zero = formatSummary({ ...base, checks: 0 }, "x").body;
    expect(zero).toContain("No checks ran");
    const one = formatSummary({ competitors: 1, pages: 1, checks: 1, failedChecks: 0, changeCount: 1, perCompetitor: [{ name: "A", checks: 1, failed: 0, changes: ["Price up"], changeCount: 1 }] }, "x").body;
    expect(one).toContain("1 competitor, 1 page, 1 check this week. 1 change detected.");
    expect(one).toContain("A: 1 change\n- Price up");
  });

  it("builds counts from real checks, counts failures, delivers once in-app with no SMTP, and is on by default", async () => {
    const db = dbmod.getDb();
    const bad = await addPage(`${baseUrl}/fail`, "other");
    await handleCrawlPage({ pageId: bad.id, workspaceId });
    const { buildWeeklySummary, runDueHeartbeats, deliverHeartbeat } = await import("@/lib/heartbeat");
    const end = new Date(Date.now() + 60_000);
    const start = new Date(Date.now() - 7 * 24 * 3600_000);
    const s = await buildWeeklySummary(workspaceId, start, end);
    expect(s.competitors).toBe(1);
    expect(s.pages).toBeGreaterThanOrEqual(3);
    expect(s.checks).toBeGreaterThanOrEqual(3);
    expect(s.failedChecks).toBeGreaterThanOrEqual(1);
    expect(s.perCompetitor[0].failed).toBe(s.failedChecks);

    // workspace younger than a week: not due yet
    expect((await runDueHeartbeats(new Date())).delivered).toBe(0);
    // a week later: delivered to the member without any preference row or SMTP
    const later = new Date(Date.now() + 8 * 24 * 3600_000);
    expect((await runDueHeartbeats(later)).delivered).toBe(1);
    const rows = await db.select().from(schema.notifications).where(and(eq(schema.notifications.workspaceId, workspaceId), eq(schema.notifications.channel, "in_app")));
    expect(rows).toHaveLength(1);
    expect(rows[0].title).toMatch(/^Weekly summary/);
    expect(rows[0].sentAt).toBeNull(); // no email sent: SMTP not configured
    // not delivered twice (move the stored row to the simulated clock)
    await db.update(schema.notifications).set({ createdAt: later }).where(eq(schema.notifications.id, rows[0].id));
    expect((await runDueHeartbeats(new Date(later.getTime() + 3600_000))).delivered).toBe(0);
    const again = await deliverHeartbeat(workspaceId, start, end, rows[0].dedupKey!);
    expect(again.created).toBe(0);
  }, 90000);
});

describe("duplicates and availability", () => {
  it("collapses handle variants, keeps the unsuffixed one, drops products already watched", async () => {
    const { collapseProductUrls, productHandleKey } = await import("@/lib/crawler/dedupe");
    const u = (h: string) => ({ url: `https://www.mavin-wear.com/products/${h}` });
    const r = collapseProductUrls([u("mavin-essential-long-socks-1"), u("mavin-essential-long-socks"), u("rival-slim-tee"), u("rival-slim-tee-1"), u("rival-slim-tee-3"), u("essential-jersey-shorts-1"), u("essential-jersey-shorts-2"), { url: "https://www.mavin-wear.com/pricing" }]);
    expect(r.kept.map((x) => x.url.split("/").pop())).toEqual(["mavin-essential-long-socks", "rival-slim-tee", "essential-jersey-shorts-1", "pricing"]);
    expect(r.dropped).toHaveLength(4);
    const w = collapseProductUrls([u("rival-slim-tee-1"), u("other")], [`https://mavin-wear.com/products/rival-slim-tee`]);
    expect(w.kept.map((x) => x.url.split("/").pop())).toEqual(["other"]);
    expect(productHandleKey("https://s.com/collections/x")).toBeNull();
    expect(productHandleKey("https://s.com/products/tee-2024")).toBe("s.com/products/tee");
  });

  it("reads schema.org availability and never invents it", async () => {
    const { extractStructuredProduct, normalizeAvailability } = await import("@/lib/pricing/structured");
    const mk = (av?: string) => `<script type="application/ld+json">${JSON.stringify({ "@type": "Product", name: "Tee", offers: { price: "650", priceCurrency: "EGP", ...(av ? { availability: av } : {}) } })}</script>`;
    expect(extractStructuredProduct(mk("http://schema.org/OutOfStock"))!.availability).toBe("OutOfStock");
    expect(extractStructuredProduct(mk("https://schema.org/InStock"))!.availability).toBe("InStock");
    expect(extractStructuredProduct(mk())!.availability).toBeNull();
    expect(extractStructuredProduct(mk("http://schema.org/PreOrder"))!.availability).toBeNull();
    expect(extractStructuredProduct(mk("http://schema.org/OutOfStock"))!.priceMonthly).toBe(650); // sold out keeps its price
    expect(normalizeAvailability("SoldOut")).toBe("OutOfStock");
  });
});

describe("page notes", () => {
  it("explains pages that redirect home or hold no product, and stays quiet otherwise", async () => {
    const { pageNote } = await import("@/worker/crawl-page");
    const u = "https://www.mavin-wear.com/products/rival-slim-tee-2";
    expect(pageNote(u, "products", "https://www.mavin-wear.com/", true, false)).toMatch(/redirects to the homepage/);
    expect(pageNote(u, "products", u, true, false)).toMatch(/No product found/);
    expect(pageNote(u, "products", u, true, true)).toBeNull();
    expect(pageNote("https://s.com/pricing", "pricing", "https://s.com/pricing", true, false)).toBeNull();
    expect(pageNote("https://s.com/", "homepage", "https://s.com/", false, false)).toBeNull();
  });
});

describe("storage: change-only writes and retention", () => {
  it("an unchanged check writes no snapshot, screenshot or thumbnail", async () => {
    const db = dbmod.getDb();
    const [p] = await db.select().from(schema.monitoredPages).where(eq(schema.monitoredPages.url, `${baseUrl}/p/noimg`));
    const count = async () => ({
      snaps: (await db.select().from(schema.snapshots)).length,
      assets: (await db.select().from(schema.snapshotAssets)).length,
      hist: (await db.select().from(schema.pricingHistory)).length,
    });
    const files = () => { const root = path.join(process.env.DATA_DIR!, "storage"); let n = 0; const walk = (d: string) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) f.isDirectory() ? walk(path.join(d, f.name)) : n++; }; walk(root); return n; };
    await db.update(schema.monitoredPages).set({ status: "active" }).where(eq(schema.monitoredPages.id, p.id));
    const before = { ...(await count()), files: files() };
    const r = (await handleCrawlPage({ pageId: p.id, workspaceId })) as { duplicate?: boolean };
    expect(r.duplicate).toBe(true);
    expect({ ...(await count()), files: files() }).toEqual(before);
  }, 60000);

  it("retention thins old screenshots to one per month, keeps everything else, and reports sizes", async () => {
    const db = dbmod.getDb();
    const { putAsset, getAsset } = await import("@/lib/storage");
    const { applyRetention, storageSummary } = await import("@/lib/retention");
    const [p] = await db.select().from(schema.monitoredPages).limit(1);
    const day = (n: number) => new Date(Date.now() - n * 86_400_000);
    const mk = async (daysAgo: number, tag: string) => {
      const [snap] = await db.insert(schema.snapshots).values({ workspaceId, pageId: p.id, method: "http", contentHash: `ret-${tag}`, capturedAt: day(daysAgo) }).returning();
      const a = await putAsset(workspaceId, Buffer.from(`shot-${tag}`.repeat(50)), "jpg", "image/jpeg");
      await db.insert(schema.snapshotAssets).values({ snapshotId: snap.id, kind: "screenshot_desktop", storageKey: a.key, contentType: "image/jpeg", byteSize: a.byteSize });
      const h = await putAsset(workspaceId, Buffer.from(`html-${tag}`), "html.gz", "application/gzip");
      await db.insert(schema.snapshotAssets).values({ snapshotId: snap.id, kind: "raw_html", storageKey: h.key, contentType: "application/gzip", byteSize: h.byteSize });
      return { snap, key: a.key };
    };
    // two old versions in one month (older one should go), one old version alone in its month, one recent
    const oldA = await mk(200, "a"); const oldB = await mk(199, "b"); const lone = await mk(150, "c"); const recent = await mk(2, "d");
    const histBefore = (await db.select().from(schema.pricingHistory)).length;
    const s = await storageSummary(workspaceId, 90);
    expect(s.versions).toBeGreaterThanOrEqual(4);
    expect(s.screenshotBytes).toBeGreaterThan(0);
    expect(s.removable.screenshots).toBeGreaterThanOrEqual(1);
    const r = await applyRetention(workspaceId, 90);
    expect(r.removed).toBeGreaterThanOrEqual(1);
    const has = async (id: string) => (await db.select().from(schema.snapshotAssets).where(and(eq(schema.snapshotAssets.snapshotId, id), eq(schema.snapshotAssets.kind, "screenshot_desktop")))).length;
    expect(await has(oldA.snap.id)).toBe(0);
    expect(await getAsset(oldA.key)).toBeNull();
    expect(await has(oldB.snap.id)).toBe(1); // newest of its month
    expect(await has(lone.snap.id)).toBe(1);
    expect(await has(recent.snap.id)).toBe(1);
    // snapshot rows, raw page copies and price history all stay
    expect((await db.select().from(schema.snapshots).where(eq(schema.snapshots.id, oldA.snap.id))).length).toBe(1);
    expect((await db.select().from(schema.snapshotAssets).where(and(eq(schema.snapshotAssets.snapshotId, oldA.snap.id), eq(schema.snapshotAssets.kind, "raw_html")))).length).toBe(1);
    expect((await db.select().from(schema.pricingHistory)).length).toBe(histBefore);
    // keep-everything setting removes nothing
    expect((await applyRetention(workspaceId, null)).removed).toBe(0);
  }, 60000);
});

import { extractStructuredProduct as _esp } from "@/lib/pricing/structured";
describe("ProductGroup variants", () => {
  const mk = (a: string[]) => `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "ProductGroup", name: "Tee", hasVariant: a.map((x, i) => ({ "@type": "Product", name: `Tee ${i}`, offers: { "@type": "Offer", price: "650.00", priceCurrency: "EGP", availability: `http://schema.org/${x}` } })) })}</script>`;
  it("all variants out of stock -> OutOfStock", () => { expect(_esp(mk(["OutOfStock", "OutOfStock"]))?.availability).toBe("OutOfStock"); });
  it("one variant in stock -> InStock", () => { expect(_esp(mk(["OutOfStock", "InStock"]))?.availability).toBe("InStock"); });
});
