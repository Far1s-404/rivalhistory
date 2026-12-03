/**
 * Local dev only (embedded PGlite): apply pending migrations inside the server process,
 * so the app never runs against an older schema and never needs a second process to open
 * the same data directory. A database that cannot open is reported once, clearly.
 */
import path from "node:path";
import { env } from "@/lib/env";

export function dbDir() {
  return path.resolve(env.dataDir, "pg");
}

export function isDbInitError(e: unknown) {
  return /PGlite failed to initialize|failed to initialize|database system is|Aborted\(\)|lock|EEXIST|ENOTDIR|EACCES|EBUSY|EPERM|EISDIR/i.test(e instanceof Error ? e.message : String(e));
}

export function dbOpenHelp() {
  const dir = dbDir();
  return `Database could not open (${dir}). Usually the previous server has not fully released it yet (on Windows this can take several seconds after stopping node), or another node process still has it open. Wait about 10 seconds with no node process running, then start again; if it still fails, rename that folder to pg.bak (nothing is deleted). Migrations run automatically.`;
}

/** One plain sentence for a user-facing error when the database is not usable. */
export function dbUnavailableMessage(e: unknown): string | null {
  const chain: string[] = [];
  for (let x: unknown = e; x; x = (x as { cause?: unknown }).cause) chain.push(x instanceof Error ? x.message : String(x));
  const text = chain.join(" | ");
  if (isDbInitError(text) || /relation .* does not exist|no such table|database is closed|PGlite is closed/i.test(text)) {
    return "The database is not ready or could not be opened, so nothing can load. Check the terminal where the server runs for the line starting with \"Database could not open\", or restart the server.";
  }
  return null;
}
