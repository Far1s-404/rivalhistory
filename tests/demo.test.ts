import { describe, it, expect, beforeAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sql } from "drizzle-orm";

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "rh-demo-"));
delete process.env.DATABASE_URL;
delete process.env.AI_PROVIDER; delete process.env.AI_API_KEY;

let db: ReturnType<(typeof import("@/db/client"))["getDb"]>;
let schema: (typeof import("@/db/client"))["schema"];
let wsId = "", realCompId = "", realPageId = "", realKey = "";
const count = async (t: string) => Number(((await db.execute(sql.raw(`select count(*)::int n from "${t}"`))) as unknown as { rows: { n: number }[] }).rows[0].n);
const storageFiles = () => { const root = path.join(process.env.DATA_DIR!, "storage"); return fs.existsSync(root) ? fs.readdirSync(root, { recursive: true }).filter((f) => String(f).includes(".")).length : 0; };
const TABLES = ["competitor", "monitored_page", "snapshot", "snapshot_asset", "detected_change", "change_evidence", "pricing_plan", "pricing_history", "product_change", "report", "queue_job"];

beforeAll(async () => {
  const m = await import("@/db/client");
  db = m.getDb(); schema = m.schema;
  await db.insert(schema.users).values({ id: "demo-u", name: "D", email: "d@t.dev" });
  const [ws] = await db.insert(schema.workspaces).values({ name: "W", slug: "w-demo", createdBy: "demo-u" }).returning();
  wsId = ws.id;
  // real data that must survive Load + Clear
  const [c] = await db.insert(schema.competitors).values({ workspaceId: wsId, name: "Real Co", domain: "realco.com", url: "https://realco.com" }).returning();
  realCompId = c.id;
  const [p] = await db.insert(schema.monitoredPages).values({ workspaceId: wsId, competitorId: c.id, url: "https://realco.com/", normalizedUrl: "https://realco.com/", category: "homepage", status: "active" }).returning();
  realPageId = p.id;
  const { putAsset } = await import("@/lib/storage");
  const a = await putAsset(wsId, Buffer.from("real screenshot bytes"), "jpg", "image/jpeg");
  realKey = a.key;
  const [s] = await db.insert(schema.snapshots).values({ workspaceId: wsId, pageId: p.id, method: "http", contentHash: "real1", visibleText: "hello" }).returning();
  await db.insert(schema.snapshotAssets).values({ snapshotId: s.id, kind: "screenshot_desktop", storageKey: a.key, contentType: "image/jpeg", byteSize: a.byteSize });
  await db.insert(schema.queueJobs).values({ queue: "default", type: "crawl_page", payload: { pageId: realPageId, workspaceId: wsId } });
}, 60000);

describe("demo data", () => {
  it("loads idempotently, windows differ, clear leaves real data untouched with no orphans", async () => {
    const { loadDemo, clearDemo, demoStatus } = await import("@/lib/demo/load");
    const { generateReport } = await import("@/lib/reports/generate");
    const before: Record<string, number> = {};
    for (const t of TABLES) before[t] = await count(t);
    const filesBefore = storageFiles();

    const r1 = await loadDemo(wsId);
    expect(r1.created).toHaveLength(3);
    expect((await demoStatus(wsId)).competitors).toBe(3);
    const after1: Record<string, number> = {};
    for (const t of TABLES) after1[t] = await count(t);
    const r2 = await loadDemo(wsId); // idempotent
    expect(r2.created).toHaveLength(0);
    expect(r2.skipped).toHaveLength(3);
    for (const t of TABLES) expect(await count(t)).toBe(after1[t]);

    // history reads like 8 weeks, with real screenshots (jpeg bytes) per version and >= 2 versions on every page
    const perPage = (await db.execute(sql`select page_id, count(*)::int n from snapshot group by page_id having count(*) >= 2`)) as unknown as { rows: unknown[] };
    expect(perPage.rows.length).toBe(6);
    expect(Number(after1["snapshot_asset"]) - before["snapshot_asset"]).toBe(Number(after1["snapshot"]) - before["snapshot"]);
    const types = ((await db.execute(sql`select distinct change_type from product_change`)) as unknown as { rows: { change_type: string }[] }).rows.map((r) => r.change_type);
    for (const t of ["added", "removed", "price_up", "price_down", "sold_out", "back_in_stock"]) expect(types).toContain(t);

    // 7 / 30 / 90 day reports differ and grow
    const now = Date.now();
    const rep = async (d: number) => {
      const id = await generateReport({ workspaceId: wsId, userId: "demo-u", kind: "on_demand", periodStart: new Date(now - d * 86400000), periodEnd: new Date(now + 1000) });
      const [row] = (await db.select().from(schema.reports).where(sql`${schema.reports.id} = ${id}`));
      return row.content as unknown as { totals: { changes: number; pricingMovements: number }; includesDemo?: boolean; sections: { competitorName: string; demo?: boolean }[] };
    };
    const [r7, r30, r90] = [await rep(7), await rep(30), await rep(90)];
    expect(r7.includesDemo).toBe(true);
    expect(r7.totals.changes).toBeGreaterThanOrEqual(5);
    expect(r30.totals.changes).toBeGreaterThan(r7.totals.changes + 4);
    expect(r90.totals.changes).toBeGreaterThan(r30.totals.changes + 3);
    expect(r30.totals.pricingMovements).toBeGreaterThan(r7.totals.pricingMovements);
    expect(r90.totals.pricingMovements).toBeGreaterThan(r30.totals.pricingMovements);
    const cats = async (d: number) => ((await db.execute(sql.raw(`select category, count(*)::int n from detected_change where detected_at > now() - interval '${d} days' group by 1 order by 1`))) as unknown as { rows: { category: string; n: number }[] }).rows.map((r) => `${r.category}:${r.n}`).join(",");
    const [c7, c30, c90] = [await cats(7), await cats(30), await cats(90)];
    expect(new Set([c7, c30, c90]).size).toBe(3);
    expect(c90.split(",").length).toBeGreaterThan(c7.split(",").length - 1);

    // a demo queue job to prove clear removes it
    const demoPage = ((await db.execute(sql`select id from monitored_page where url like '%atlas-athletics.example%' limit 1`)) as unknown as { rows: { id: string }[] }).rows[0].id;
    await db.insert(schema.queueJobs).values({ queue: "default", type: "crawl_page", payload: { pageId: demoPage, workspaceId: wsId } });

    const cleared = await clearDemo(wsId);
    expect(cleared.competitors).toBe(3);
    expect(cleared.jobs).toBe(1);
    expect(cleared.reports).toBe(0); // Clear never deletes reports
    for (const t of TABLES) expect(await count(t)).toBe(t === "report" ? before[t] + 3 : before[t]);
    expect(storageFiles()).toBe(filesBefore);
    expect((await demoStatus(wsId)).loaded).toBe(false);
    // real data intact
    expect(fs.existsSync(path.join(process.env.DATA_DIR!, "storage", realKey))).toBe(true);
    const real = (await db.execute(sql`select count(*)::int n from competitor where id = ${realCompId}`)) as unknown as { rows: { n: number }[] };
    expect(real.rows[0].n).toBe(1);

    // and it can be loaded again after clearing
    expect((await loadDemo(wsId)).created).toHaveLength(3);
    await clearDemo(wsId);
    for (const t of TABLES) expect(await count(t)).toBe(t === "report" ? before[t] + 3 : before[t]);
    // the kept reports are stored text: still readable after their competitors are gone
    const kept = (await db.select().from(schema.reports)) as unknown as { content: { sections: { competitorName: string; changes: unknown[] }[] } }[];
    expect(kept.length).toBe(3);
    expect(kept[2].content.sections.length).toBeGreaterThan(0);
    expect(kept.some((r) => r.content.sections.some((s) => s.changes.length > 0))).toBe(true);
  }, 120000);
});
