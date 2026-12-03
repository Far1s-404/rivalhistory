/**
 * Standalone monitoring worker for production (connects to managed Postgres
 * via DATABASE_URL). For local dev the worker runs inside the Next.js server
 * process (see instrumentation.ts), because embedded PGlite is single-process.
 */
import { startWorkerLoop } from "./loop";
import { closeBrowser } from "@/lib/crawler/browser-capture";

const WORKER_ID = `worker-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
startWorkerLoop(WORKER_ID);

const shutdown = async () => {
  await closeBrowser();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
