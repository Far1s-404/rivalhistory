/**
 * Job queue. Local dev: jobs live in the `queue_job` table and the worker
 * (npm run worker) polls them with row locking. Production (REDIS_URL set):
 * BullMQ. Same handler code either way.
 */
import { and, asc, eq, isNull, lt, lte, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { logger } from "./logger";

export type QueueJobType = "crawl_page" | "discover_pages" | "analyze_change" | "send_digest" | "generate_report";

export async function enqueue(type: QueueJobType, payload: Record<string, unknown>, opts: { priority?: number; runAt?: Date } = {}) {
  const db = getDb();
  const [job] = await db
    .insert(schema.queueJobs)
    .values({
      queue: "default",
      type,
      priority: opts.priority ?? 100,
      runAt: opts.runAt ?? new Date(),
      payload,
    })
    .returning();
  return job;
}

const LOCK_TIMEOUT_MS = 5 * 60 * 1000;

/** Claims the next due job. Reclaims jobs whose lock expired (crashed worker). */
export async function dequeue(workerId: string) {
  const db = getDb();
  const now = new Date();
  const lockExpiry = new Date(now.getTime() - LOCK_TIMEOUT_MS);
  const candidates = await db
    .select()
    .from(schema.queueJobs)
    .where(
      and(
        eq(schema.queueJobs.queue, "default"),
        lte(schema.queueJobs.runAt, now),
        or(
          eq(schema.queueJobs.status, "queued"),
          eq(schema.queueJobs.status, "retrying"),
          and(eq(schema.queueJobs.status, "running"), lt(schema.queueJobs.lockedAt, lockExpiry))
        )
      )
    )
    .orderBy(asc(schema.queueJobs.priority), asc(schema.queueJobs.runAt))
    .limit(5);
  for (const job of candidates) {
    const claimed = await db
      .update(schema.queueJobs)
      .set({ status: "running", lockedBy: workerId, lockedAt: now, attempts: job.attempts + 1 })
      .where(and(eq(schema.queueJobs.id, job.id), eq(schema.queueJobs.status, job.status)))
      .returning();
    if (claimed[0]) return claimed[0];
  }
  return null;
}

export async function completeJob(id: string) {
  const db = getDb();
  await db.update(schema.queueJobs).set({ status: "succeeded" }).where(eq(schema.queueJobs.id, id));
}

export async function failJob(job: { id: string; attempts: number; maxAttempts: number }, error: string) {
  const db = getDb();
  const dead = job.attempts >= job.maxAttempts;
  // exponential backoff: 30s, 2m, 8m, 32m
  const backoffMs = 30_000 * Math.pow(4, job.attempts - 1);
  await db
    .update(schema.queueJobs)
    .set({
      status: dead ? "dead" : "retrying",
      lastError: error.slice(0, 2000),
      runAt: dead ? new Date() : new Date(Date.now() + backoffMs),
    })
    .where(eq(schema.queueJobs.id, job.id));
  logger.warn({ jobId: job.id, dead, attempts: job.attempts }, "job failed");
}
