/**
 * Report generation tests: facts-only without AI, AI summary with a mock provider.
 * Two suites in one file; the no-AI suite runs first with AI env unset.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "rh-reports-"));
delete process.env.AI_PROVIDER;
delete process.env.AI_API_KEY;
delete process.env.AI_BASE_URL;
delete process.env.AI_MODEL;

type Db = typeof import("@/db/client");
let dbmod: Db;
let schema: Db["schema"];
let workspaceId = "";
let competitorId = "";
let snapshotIds: string[] = [];

async function seed() {
  const db = dbmod.getDb();
  await db.insert(schema.users).values({ id: "rep-user", name: "Rep", email: "rep@t.dev" });
  const [ws] = await db.insert(schema.workspaces).values({ name: "Rep WS", slug: "rep-ws", createdBy: "rep-user" }).returning();
  workspaceId = ws.id;
  const [comp] = await db.insert(schema.competitors).values({ workspaceId, name: "Fixture", domain: "fixture.test", url: "https://fixture.test" }).returning();
  competitorId = comp.id;
  const [page] = await db.insert(schema.monitoredPages).values({
    workspaceId, competitorId, url: "https://fixture.test/pricing",
    normalizedUrl: "https://fixture.test/pricing", category: "pricing", frequency: "daily", status: "active",
  }).returning();
  const mk = async (text: string, hash: string) => {
    const [s] = await db.insert(schema.snapshots).values({
      workspaceId, pageId: page.id, method: "http", httpStatus: 200, contentHash: hash, visibleText: text, wordCount: 10,
    }).returning();
    return s.id;
  };
  snapshotIds = [await mk("$29", "h1"), await mk("$39", "h2")];
  await db.insert(schema.detectedChanges).values({
    workspaceId, pageId: page.id, previousSnapshotId: snapshotIds[0], newSnapshotId: snapshotIds[1],
    changeType: "modified", category: "pricing", importanceScore: 85, confidenceScore: 0.95,
    summary: 'Pricing text changed: "$29" -> "$39"', previousValue: "$29", newValue: "$39",
  });
  const [plan] = await db.insert(schema.pricingPlans).values({ workspaceId, competitorId, name: "Pro" }).returning();
  await db.insert(schema.pricingHistory).values([
    { planId: plan.id, snapshotId: snapshotIds[0], priceMonthly: 29, currency: "USD", capturedAt: new Date(Date.now() - 86400000) },
    { planId: plan.id, snapshotId: snapshotIds[1], priceMonthly: 39, currency: "USD", capturedAt: new Date() },
  ]);
}

beforeAll(async () => {
  dbmod = await import("@/db/client");
  schema = dbmod.schema;
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const client = new PGlite(process.env.DATA_DIR + "/pg");
  await migrate(drizzle(client, { schema }), { migrationsFolder: path.resolve("db/migrations") });
  await client.close();
  await seed();
}, 60000);

describe("report generation without AI", () => {
  it("weekly scheduler generates once per week per active workspace, then skips", async () => {
    const { generateDueWeeklyReports } = await import("@/worker/weekly-reports");
    const first = await generateDueWeeklyReports();
    expect(first.generated).toHaveLength(1); // seeded workspace has fresh changes
    expect(first.skipped).toBe(0);
    const db = dbmod.getDb();
    const rows = await db.select().from(schema.reports);
    expect(rows).toHaveLength(1);
    expect(rows[0].kind).toBe("weekly");
    expect(rows[0].createdBy).toBe("rep-user"); // workspace owner
    const second = await generateDueWeeklyReports();
    expect(second.generated).toHaveLength(0); // idempotent: report younger than 7 days
    expect(second.skipped).toBe(1);
    // a workspace with no changes in the period gets no noise report
    await db.insert(schema.users).values({ id: "quiet-user", name: "Q", email: "q@t.dev" });
    const [qws] = await db.insert(schema.workspaces).values({ name: "Quiet WS", slug: "quiet-ws", createdBy: "quiet-user" }).returning();
    const third = await generateDueWeeklyReports(new Date(Date.now() + 8 * 24 * 3600_000));
    expect(third.generated).toHaveLength(0);
    expect(qws.id).toBeTruthy();
  });

  it("builds a complete facts-only report and says the summary is off", async () => {
    const { generateReport } = await import("@/lib/reports/generate");
    const id = await generateReport({
      workspaceId, userId: "rep-user", kind: "weekly",
      periodStart: new Date(Date.now() - 7 * 86400000), periodEnd: new Date(),
    });
    const db = dbmod.getDb();
    const { eq } = await import("drizzle-orm");
    const [report] = await db.select().from(schema.reports).where(eq(schema.reports.id, id));
    expect(report.kind).toBe("weekly");
    expect(report.title).toContain("Weekly");
    const content = report.content as unknown as import("@/lib/reports/generate").ReportContent;
    expect(content.generatedWith.ai).toBe(false);
    expect(content.aiSummary).toBeNull();
    expect(content.totals.changes).toBe(1);
    expect(content.totals.pricingMovements).toBe(1);
    expect(content.sections).toHaveLength(1);
    expect(content.sections[0].competitorName).toBe("Fixture");
    expect(content.sections[0].changes[0].summary).toContain("$39");
    const pm = content.sections[0].pricingMovements;
    expect(pm).toHaveLength(1); // baseline row folded into the movement, not a second event
    expect(pm[0].previousPrice).toBe(29);
    expect(pm[0].newPrice).toBe(39);
  });

  it("reports an empty period honestly instead of fabricating content", async () => {
    const { generateReport } = await import("@/lib/reports/generate");
    const id = await generateReport({
      workspaceId, userId: "rep-user", kind: "weekly",
      periodStart: new Date(Date.now() - 3650 * 86400000), periodEnd: new Date(Date.now() - 3600 * 86400000),
    });
    const db = dbmod.getDb();
    const { eq } = await import("drizzle-orm");
    const [report] = await db.select().from(schema.reports).where(eq(schema.reports.id, id));
    const content = report.content as unknown as import("@/lib/reports/generate").ReportContent;
    expect(content.totals.changes).toBe(0);
    expect(content.sections).toHaveLength(0);
  });
});

describe("report generation with a mock AI provider", () => {
  let server: http.Server;

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      let body = "";
      req.on("data", (d) => (body += d));
      req.on("end", () => {
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({
          model: "fixture-model",
          choices: [{ message: { content: "Fixture raised its Pro plan price from $29 to $39 this week, the only significant movement captured. Worth watching for customer reactions." } }],
          usage: { prompt_tokens: 300, completion_tokens: 40 },
        }));
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const port = (server.address() as { port: number }).port;
    process.env.AI_PROVIDER = "custom";
    process.env.AI_BASE_URL = `http://127.0.0.1:${port}/v1`;
    process.env.AI_API_KEY = "fixture-key";
    process.env.AI_MODEL = "fixture-model";
  });

  afterAll(async () => {
    await new Promise((r) => server.close(r));
    delete process.env.AI_PROVIDER;
    delete process.env.AI_BASE_URL;
    delete process.env.AI_API_KEY;
    delete process.env.AI_MODEL;
  });

  it("adds a labeled AI summary on top of the same facts", async () => {
    // fresh module registry + fresh DATA_DIR (PGlite holds a dir lock) so the
    // env singleton picks up the AI provider settings
    const { vi } = await import("vitest");
    process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "rh-reports-ai-"));
    vi.resetModules();
    // db/client caches the connection on globalThis - clear it for the new dir
    (globalThis as unknown as { __rhState?: unknown }).__rhState = undefined;
    const dbmod2 = await import("@/db/client");
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    const client = new PGlite(process.env.DATA_DIR + "/pg");
    await migrate(drizzle(client, { schema: dbmod2.schema }), { migrationsFolder: path.resolve("db/migrations") });
    await client.close();
    const db2 = dbmod2.getDb();
    await db2.insert(dbmod2.schema.users).values({ id: "rep-user", name: "Rep", email: "rep@t.dev" });
    const [ws2] = await db2.insert(dbmod2.schema.workspaces).values({ name: "Rep WS", slug: "rep-ws", createdBy: "rep-user" }).returning();
    const [comp2] = await db2.insert(dbmod2.schema.competitors).values({ workspaceId: ws2.id, name: "Fixture", domain: "fixture.test", url: "https://fixture.test" }).returning();
    const [page2] = await db2.insert(dbmod2.schema.monitoredPages).values({
      workspaceId: ws2.id, competitorId: comp2.id, url: "https://fixture.test/pricing",
      normalizedUrl: "https://fixture.test/pricing", category: "pricing", frequency: "daily", status: "active",
    }).returning();
    const [s1] = await db2.insert(dbmod2.schema.snapshots).values({ workspaceId: ws2.id, pageId: page2.id, method: "http", httpStatus: 200, contentHash: "a1", visibleText: "$29", wordCount: 5 }).returning();
    const [s2] = await db2.insert(dbmod2.schema.snapshots).values({ workspaceId: ws2.id, pageId: page2.id, method: "http", httpStatus: 200, contentHash: "a2", visibleText: "$39", wordCount: 5 }).returning();
    await db2.insert(dbmod2.schema.detectedChanges).values({
      workspaceId: ws2.id, pageId: page2.id, previousSnapshotId: s1.id, newSnapshotId: s2.id,
      changeType: "modified", category: "pricing", importanceScore: 85, confidenceScore: 0.95,
      summary: "Pricing text changed: $29 -> $39", previousValue: "$29", newValue: "$39",
    });

    const { generateReport } = await import("@/lib/reports/generate");
    const id = await generateReport({
      workspaceId: ws2.id, userId: "rep-user", kind: "weekly",
      periodStart: new Date(Date.now() - 7 * 86400000), periodEnd: new Date(),
    });
    const { eq } = await import("drizzle-orm");
    const [report] = await db2.select().from(dbmod2.schema.reports).where(eq(dbmod2.schema.reports.id, id));
    const content = report.content as unknown as import("@/lib/reports/generate").ReportContent;
    expect(content.generatedWith.ai).toBe(true);
    expect(content.generatedWith.provider).toBe("custom");
    expect(content.aiSummary).toContain("$29 to $39");
    expect(content.totals.changes).toBe(1); // same facts underneath
  });
});
