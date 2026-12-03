/**
 * Next.js server startup hook. Deliberately does not touch the database: the DB opens and migrates
 * lazily on the first query (db/client.ts). In local dev (no DATABASE_URL) the worker loop runs in
 * this process; it only starts a timer, and its first query triggers the same lazy init.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.RUN_WORKER === "0") return;
  if (process.env.DATABASE_URL) return; // production: worker runs as its own process
  const { startWorkerLoop } = await import("@/worker/loop");
  const workerId = `dev-server-${Date.now()}`;
  (globalThis as Record<string, unknown>).__rhWorkerStop = startWorkerLoop(workerId);
}
