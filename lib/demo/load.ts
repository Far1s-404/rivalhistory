/**
 * Demo data: an explicit, reversible way to see RivalHistory with history in it.
 * Never loaded automatically. Everything it creates hangs off competitors marked metadata.demo = "1",
 * so clearDemo can remove it (rows, stored files, queue jobs, demo reports) without touching real data.
 * Pages are created paused: the crawler never visits the fictional .example domains.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { putAsset, deleteAsset } from "@/lib/storage";
import { DEMO_COMPETITORS, HISTORY_DAYS, stateAt, versionsFor, money, type DemoEvent, type DemoCompetitor, type DemoProduct } from "./story";

const ASSETS = () => path.resolve(process.cwd(), "demo-assets");
const DAY = 86_400_000;
const isDemo = sql`${schema.competitors.metadata}->>'demo' = '1'`;

function at(now: Date, day: number) {
  const d = new Date(now.getTime() - day * DAY);
  d.setUTCHours(9, 30, 0, 0);
  return d;
}
const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const pct = (a: number, b: number) => Math.abs(Math.round(((b - a) / a) * 100));

function pageText(c: DemoCompetitor, pg: "home" | "shop", day: number) {
  const s = stateAt(c, day);
  const lines = pg === "home"
    ? [s.home.banner ?? "", s.home.headline, s.home.sub, s.home.cta, s.home.feature ?? "", ...s.products.slice(0, 4).map((p) => `${p.name} ${money(p.price)}`)]
    : [s.home.banner ?? "", `All products (${s.products.length})`, ...s.products.map((p) => `${p.name} ${money(p.price)}${p.soldOut ? " Sold out" : ""}`)];
  return lines.filter(Boolean).join("\n");
}

interface Described { category: "pricing" | "headline" | "cta" | "feature" | "marketing_message" | "content"; changeType: "added" | "removed" | "modified"; importance: number; summary: string; prev: string | null; next: string | null }

function describe(c: DemoCompetitor, e: DemoEvent): Described {
  const before = stateAt(c, e.day + 0.5);
  if (e.page === "home") {
    const pv = e.type === "headline" ? before.home.headline : e.type === "cta" ? before.home.cta : e.type === "banner" ? before.home.banner : before.home.feature;
    if (e.type === "headline") return { category: "headline", changeType: "modified", importance: 75, summary: `Headline changed: "${pv}" → "${e.to}"`, prev: pv, next: e.to };
    if (e.type === "cta") return { category: "cta", changeType: "modified", importance: 55, summary: `Call to action changed: "${pv}" → "${e.to}"`, prev: pv, next: e.to };
    if (e.type === "banner") return { category: "marketing_message", changeType: "added", importance: 62, summary: `New promo banner: "${e.to}"`, prev: pv, next: e.to };
    return { category: "feature", changeType: "added", importance: 70, summary: `New on the homepage: "${e.to}"`, prev: pv, next: e.to };
  }
  if (e.type === "added") return { category: "pricing", changeType: "added", importance: 68, summary: `${e.product.name} first seen at ${money(e.product.price)}`, prev: null, next: money(e.product.price) };
  const p = before.products.find((x) => x.name === (e as { product: string }).product)!;
  const pn = (e as { product: string }).product;
  if (e.type === "removed") return { category: "pricing", changeType: "removed", importance: 72, summary: `${pn} no longer listed`, prev: money(p.price), next: null };
  if (e.type === "sold_out") return { category: "content", changeType: "modified", importance: 52, summary: `${pn} is now sold out`, prev: "In stock", next: "Sold out" };
  if (e.type === "back_in_stock") return { category: "content", changeType: "modified", importance: 45, summary: `${pn} is back in stock`, prev: "Sold out", next: "In stock" };
  const pe = e as Extract<DemoEvent, { type: "price" }>;
  const up = pe.to > p.price;
  const big = pct(p.price, pe.to);
  return { category: "pricing", changeType: "modified", importance: Math.min(96, 80 + big), summary: `${pe.product} price ${up ? "up" : "down"} from ${money(p.price)} to ${money(pe.to)} (${up ? "+" : "-"}${big}%)`, prev: money(p.price), next: money(pe.to) };
}

function productChangeType(e: DemoEvent): string {
  if (e.page !== "shop") return "";
  if (e.type === "price") return "";
  return e.type;
}

export interface DemoStatus { loaded: boolean; competitors: number }

export async function demoStatus(workspaceId: string): Promise<DemoStatus> {
  const db = getDb();
  const rows = await db.select({ id: schema.competitors.id }).from(schema.competitors).where(and(eq(schema.competitors.workspaceId, workspaceId), isDemo));
  return { loaded: rows.length > 0, competitors: rows.length };
}

export async function loadDemo(workspaceId: string, now = new Date()): Promise<{ created: string[]; skipped: string[] }> {
  const db = getDb();
  const created: string[] = [];
  const skipped: string[] = [];
  const existing = await db.select({ domain: schema.competitors.domain }).from(schema.competitors).where(eq(schema.competitors.workspaceId, workspaceId));
  const have = new Set(existing.map((e) => e.domain));
  const thumbCache = new Map<string, { key: string; bytes: number }>();
  const thumbFor = async (p: DemoProduct) => {
    const k = `${p.kind}-${p.color.slice(1)}`;
    const hit = thumbCache.get(k);
    if (hit) return hit;
    const buf = fs.readFileSync(path.join(ASSETS(), "img", `${k}.webp`));
    const a = await putAsset(workspaceId, buf, "webp", "image/webp");
    const v = { key: a.key, bytes: a.byteSize };
    thumbCache.set(k, v);
    return v;
  };

  for (const c of DEMO_COMPETITORS) {
    if (have.has(c.domain)) { skipped.push(c.name); continue; }
    const [comp] = await db.insert(schema.competitors).values({
      workspaceId, name: c.name, domain: c.domain, url: `https://${c.domain}`, industry: c.industry,
      description: "Demo competitor (fictional). Added by Load demo data.", metadata: { demo: "1" }, tags: ["demo"],
      createdAt: at(now, HISTORY_DAYS), updatedAt: at(now, 0),
    }).returning();
    created.push(c.name);

    const planIds = new Map<string, string>();
    const everProducts = [...c.products, ...c.events.flatMap((e) => (e.page === "shop" && e.type === "added" ? [e.product] : []))];
    const snapIds: Record<string, string[]> = { home: [], shop: [] };

    for (const pg of ["home", "shop"] as const) {
      const versions = versionsFor(c, pg);
      const url = pg === "home" ? `https://${c.domain}/` : `https://${c.domain}/shop`;
      const [page] = await db.insert(schema.monitoredPages).values({
        workspaceId, competitorId: comp.id, url, normalizedUrl: url, category: pg === "home" ? "homepage" : "pricing",
        status: "paused", frequency: "daily", lastCrawledAt: at(now, versions[versions.length - 1].day), lastHttpStatus: 200,
        note: "Demo page. It is never crawled.", createdAt: at(now, HISTORY_DAYS), updatedAt: at(now, 0),
      }).returning();

      for (const v of versions) {
        const s = stateAt(c, v.day);
        const text = pageText(c, pg, v.day);
        const [snap] = await db.insert(schema.snapshots).values({
          workspaceId, pageId: page.id, capturedAt: at(now, v.day), httpStatus: 200, method: "http", finalUrl: url,
          title: pg === "home" ? c.name : `${c.name} - Shop`, headings: [{ level: 1, text: pg === "home" ? s.home.headline : "All products" }],
          visibleText: text, contentHash: sha(`${c.key}:${pg}:${v.index}:${text}`), textHash: sha(text), wordCount: text.split(/\s+/).length,
          createdAt: at(now, v.day),
        }).returning();
        snapIds[pg].push(snap.id);
        const shot = fs.readFileSync(path.join(ASSETS(), "shots", `${c.key}-${pg}-${v.index}.jpg`));
        const a = await putAsset(workspaceId, shot, "jpg", "image/jpeg");
        await db.insert(schema.snapshotAssets).values({ snapshotId: snap.id, kind: "screenshot_desktop", storageKey: a.key, contentType: "image/jpeg", byteSize: a.byteSize, createdAt: at(now, v.day) });

        if (pg === "shop") {
          for (const p of s.products) {
            let planId = planIds.get(p.name);
            const th = await thumbFor(p);
            if (!planId) {
              const [pl] = await db.insert(schema.pricingPlans).values({
                workspaceId, competitorId: comp.id, name: p.name, firstSeenSnapshotId: snap.id, lastSeenSnapshotId: snap.id, thumbKey: th.key, createdAt: at(now, v.day),
              }).returning();
              planId = pl.id; planIds.set(p.name, planId);
            } else {
              await db.update(schema.pricingPlans).set({ lastSeenSnapshotId: snap.id }).where(eq(schema.pricingPlans.id, planId));
            }
            await db.insert(schema.pricingHistory).values({
              planId, snapshotId: snap.id, priceMonthly: p.price, currency: "USD", interval: "one_time", isFreePlan: false, features: [],
              thumbKey: th.key, thumbBytes: th.bytes, availability: p.soldOut ? "OutOfStock" : "InStock", capturedAt: at(now, v.day),
            });
          }
        }

        if (v.index > 0) {
          for (const e of v.events) {
            const d = describe(c, e);
            const [chg] = await db.insert(schema.detectedChanges).values({
              workspaceId, pageId: page.id, previousSnapshotId: snapIds[pg][v.index - 1], newSnapshotId: snap.id,
              changeType: d.changeType, category: d.category, importanceScore: d.importance, confidenceScore: 0.95,
              summary: d.summary, previousValue: d.prev, newValue: d.next, detectedAt: at(now, v.day),
            }).returning();
            await db.insert(schema.changeEvidence).values({ changeId: chg.id, kind: "text_diff", detail: { before: d.prev, after: d.next, demo: true }, createdAt: at(now, v.day) });
            if (pg === "shop") {
              const prod = e.type === "added" ? e.product : (everProducts.find((x) => x.name === (e as { product: string }).product)!);
              const th = await thumbFor(prod);
              let type = productChangeType(e);
              let prevV: unknown = d.prev ? { price: d.prev } : null, nextV: unknown = d.next ? { price: d.next } : null;
              if (e.type === "price") {
                const pe = e as Extract<DemoEvent, { type: "price" }>;
                const p0 = stateAt(c, e.day + 0.5).products.find((x) => x.name === pe.product)!;
                type = pe.to > p0.price ? "price_up" : "price_down";
                prevV = { priceMonthly: p0.price }; nextV = { priceMonthly: pe.to };
              } else if (e.type === "sold_out" || e.type === "back_in_stock") {
                prevV = { availability: e.type === "sold_out" ? "InStock" : "OutOfStock" }; nextV = { availability: e.type === "sold_out" ? "OutOfStock" : "InStock" };
              }
              const name = e.type === "added" ? e.product.name : (e as { product: string }).product;
              if (e.type === "removed") await db.update(schema.pricingPlans).set({ isCurrent: false }).where(eq(schema.pricingPlans.id, planIds.get(name)!));
              await db.insert(schema.productChanges).values({
                workspaceId, competitorId: comp.id, planId: planIds.get(name) ?? null, changeType: type, summary: d.summary,
                previousValue: prevV, newValue: nextV, snapshotId: snap.id, thumbKey: th.key, createdAt: at(now, v.day),
              });
            }
          }
        }
      }
    }
  }
  return { created, skipped };
}

export async function clearDemo(workspaceId: string): Promise<{ competitors: number; files: number; jobs: number; reports: number }> /* reports is always 0: Clear never deletes a report */ {
  const db = getDb();
  const comps = await db.select({ id: schema.competitors.id }).from(schema.competitors).where(and(eq(schema.competitors.workspaceId, workspaceId), isDemo));
  const ids = comps.map((c) => c.id);
  let files = 0, jobs = 0;
  if (ids.length === 0) return { competitors: 0, files: 0, jobs: 0, reports: 0 };

  const pages = await db.select({ id: schema.monitoredPages.id }).from(schema.monitoredPages).where(inArray(schema.monitoredPages.competitorId, ids));
  const pageIds = pages.map((p) => p.id);
  const keys = new Set<string>();
  if (pageIds.length) {
    const assets = await db.select({ k: schema.snapshotAssets.storageKey }).from(schema.snapshotAssets)
      .innerJoin(schema.snapshots, eq(schema.snapshotAssets.snapshotId, schema.snapshots.id)).where(inArray(schema.snapshots.pageId, pageIds));
    assets.forEach((a) => keys.add(a.k));
  }
  const th1 = await db.select({ k: schema.pricingPlans.thumbKey }).from(schema.pricingPlans).where(inArray(schema.pricingPlans.competitorId, ids));
  const th2 = await db.select({ k: schema.pricingHistory.thumbKey }).from(schema.pricingHistory).innerJoin(schema.pricingPlans, eq(schema.pricingHistory.planId, schema.pricingPlans.id)).where(inArray(schema.pricingPlans.competitorId, ids));
  const th3 = await db.select({ k: schema.productChanges.thumbKey }).from(schema.productChanges).where(inArray(schema.productChanges.competitorId, ids));
  [...th1, ...th2, ...th3].forEach((t) => t.k && keys.add(t.k));

  // queue jobs that point at a demo page or competitor
  for (const j of await db.select({ id: schema.queueJobs.id, payload: schema.queueJobs.payload }).from(schema.queueJobs)) {
    const p = j.payload as { pageId?: string; competitorId?: string };
    if ((p.pageId && pageIds.includes(p.pageId)) || (p.competitorId && ids.includes(p.competitorId))) {
      await db.delete(schema.queueJobs).where(eq(schema.queueJobs.id, j.id));
      jobs++;
    }
  }
  await db.delete(schema.competitors).where(inArray(schema.competitors.id, ids)); // cascades to pages, snapshots, changes, plans, history

  // stored files: remove only keys nothing else still references (keys are content-addressed)
  for (const k of keys) {
    const [a] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.snapshotAssets).where(eq(schema.snapshotAssets.storageKey, k));
    const [b] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.pricingPlans).where(eq(schema.pricingPlans.thumbKey, k));
    const [c2] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.pricingHistory).where(eq(schema.pricingHistory.thumbKey, k));
    const [d] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.productChanges).where(eq(schema.productChanges.thumbKey, k));
    if (a.n + b.n + c2.n + d.n === 0) { await deleteAsset(k); files++; }
  }
  return { competitors: ids.length, files, jobs, reports: 0 };
}
