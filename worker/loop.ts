/** Shared worker loop, used by the standalone worker and by the dev server hook. */
import { and, eq, isNull, lte } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { dequeue, completeJob, failJob, enqueue } from "@/lib/queue";
import { logger } from "@/lib/logger";
import { handleCrawlPage } from "./crawl-page";
import { handleSendDigest } from "./digest";
import { generateDueWeeklyReports } from "./weekly-reports";
import { runDueHeartbeats } from "@/lib/heartbeat";
import { runRetentionForAll } from "@/lib/retention";
import { isDbInitError, dbOpenHelp } from "@/lib/dev-bootstrap";

const POLL_MS = 3000;
const SCHEDULER_MS = 60_000;
const DIGEST_MS = 3600_000;
const WEEKLY_REPORT_CHECK_MS = 3600_000;
const HEARTBEAT_CHECK_MS = 3600_000;

async function scheduleDuePages() {
  const db = getDb();
  const due = await db
    .select({ monitored_page: schema.monitoredPages })
    .from(schema.monitoredPages)
    .innerJoin(schema.competitors, eq(schema.monitoredPages.competitorId, schema.competitors.id))
    .where(and(eq(schema.monitoredPages.status, "active"), isNull(schema.competitors.archivedAt), lte(schema.monitoredPages.nextCrawlAt, new Date())))
    .limit(50);
  for (const row of due) {
    const p = row.monitored_page;
    await enqueue("crawl_page", { pageId: p.id, workspaceId: p.workspaceId });
    await db.update(schema.monitoredPages).set({ nextCrawlAt: new Date(Date.now() + 5 * 60 * 1000) }).where(eq(schema.monitoredPages.id, p.id));
  }
  if (due.length > 0) logger.info({ count: due.length }, "scheduled due pages");
}

export function startWorkerLoop(workerId: string) {
  let stopped = false;
  let lastScheduler = 0;
  let lastDigest = 0;
  let lastRetention = Date.now() - 23 * 3600_000; // first run about an hour after start, then daily
  let lastHeartbeat = 0; // check right after start so a restart never skips a due week
  let lastWeeklyReport = Date.now(); // start timer now; first check after 1h
  let dbFailures = 0;
  const tick = async () => {
    if (stopped) return;
    let delay = POLL_MS;
    try {
      if (Date.now() - lastScheduler > SCHEDULER_MS) {
        await scheduleDuePages();
        lastScheduler = Date.now();
      }
      if (Date.now() - lastDigest > DIGEST_MS) {
        await enqueue("send_digest", {});
        lastDigest = Date.now();
      }
      if (Date.now() - lastWeeklyReport > WEEKLY_REPORT_CHECK_MS) {
        await generateDueWeeklyReports();
        lastWeeklyReport = Date.now();
      }
      if (Date.now() - lastHeartbeat > HEARTBEAT_CHECK_MS) {
        lastHeartbeat = Date.now();
        await runDueHeartbeats();
      }
      if (Date.now() - lastRetention > 24 * 3600_000) {
        lastRetention = Date.now();
        await runRetentionForAll();
      }
      const job = await dequeue(workerId);
      if (job) {
        try {
          if (job.type === "crawl_page") {
            await handleCrawlPage(job.payload as { pageId: string, workspaceId: string });
          } else if (job.type === "send_digest") {
            await handleSendDigest();
          } else {
            logger.warn({ type: job.type }, "no handler for job type yet");
          }
          await completeJob(job.id);
        } catch (e) {
          await failJob(job, e instanceof Error ? e.message : String(e));
        }
      }
      if (dbFailures > 0) { dbFailures = 0; logger.info({}, "database opened; worker resumed"); }
    } catch (e) {
      if (isDbInitError(e)) {
        // Database cannot open: say so once, then back off (15s doubling up to 5 min) instead of retrying every tick.
        dbFailures++;
        if (dbFailures === 1) logger.error({ err: String(e) }, dbOpenHelp());
        else if (dbFailures % 10 === 0) logger.warn({ attempts: dbFailures }, "database still cannot open; worker paused");
        delay = Math.min(300_000, 15_000 * 2 ** Math.min(dbFailures - 1, 5));
      } else {
        logger.error({ err: String(e) }, "worker loop error");
      }
    }
    if (!stopped) setTimeout(tick, delay);
  };
  logger.info({ workerId }, "worker loop started");
  setTimeout(tick, 500);
  return () => { stopped = true; };
}
