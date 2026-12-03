/**
 * Weekly automatic reports: for each workspace with fresh changes in the
 * last 7 days and no weekly report younger than 7 days, generate one.
 * Idempotent via the reports table itself. Workspaces with no changes in
 * the period are skipped - no empty noise reports.
 */
import { and, desc, eq, gte } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { generateReport } from "@/lib/reports/generate";
import { logger } from "@/lib/logger";

export const WEEKLY_REPORT_MS = 7 * 24 * 3600_000;

export async function generateDueWeeklyReports(now = new Date()): Promise<{ generated: string[]; skipped: number }> {
  const db = getDb();
  const workspaces = await db.select().from(schema.workspaces).limit(200);
  const generated: string[] = [];
  let skipped = 0;
  for (const ws of workspaces) {
    const recent = await db
      .select({ id: schema.reports.id, createdAt: schema.reports.createdAt })
      .from(schema.reports)
      .where(and(eq(schema.reports.workspaceId, ws.id), eq(schema.reports.kind, "weekly")))
      .orderBy(desc(schema.reports.createdAt))
      .limit(1);
    if (recent[0] && now.getTime() - recent[0].createdAt.getTime() < WEEKLY_REPORT_MS) {
      skipped++;
      continue;
    }
    const since = new Date(now.getTime() - WEEKLY_REPORT_MS);
    const changes = await db
      .select({ id: schema.detectedChanges.id })
      .from(schema.detectedChanges)
      .where(and(eq(schema.detectedChanges.workspaceId, ws.id), gte(schema.detectedChanges.detectedAt, since)))
      .limit(1);
    if (changes.length === 0) {
      skipped++;
      continue;
    }
    try {
      const id = await generateReport({
        workspaceId: ws.id,
        userId: ws.createdBy,
        kind: "weekly",
        periodStart: since,
        periodEnd: now,
      });
      generated.push(id);
      logger.info({ workspaceId: ws.id, reportId: id }, "weekly report generated");
    } catch (e) {
      logger.warn({ workspaceId: ws.id, err: String(e) }, "weekly report failed");
    }
  }
  return { generated, skipped };
}
