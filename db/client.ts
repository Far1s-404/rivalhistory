/**
 * Database client.
 * - DATABASE_URL set   -> managed PostgreSQL (production), via postgres.js
 * - DATABASE_URL empty -> PGlite (real PostgreSQL in-process, data in .data/pg) for local dev
 * Same Drizzle schema and migrations either way.
 */
import path from "node:path";
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import postgres from "postgres";
import { drizzle as drizzlePg } from "drizzle-orm/postgres-js";
import { env } from "@/lib/env";
import * as schema from "./schema";

export type Db = ReturnType<typeof drizzlePglite<typeof schema>> | ReturnType<typeof drizzlePg<typeof schema>>;

type DbState = { db?: Db; pg?: PGlite; ready?: Promise<void> };
const globalForDb = globalThis as unknown as { __rhState?: DbState };
function state(): DbState { return (globalForDb.__rhState ??= {}); }

/**
 * Dev (PGlite): open + migrate + seed lazily, once, on the first real query, in whatever context serves it.
 * A failed init is never cached: the next query opens and migrates again. Nothing touches the DB at server start.
 */
async function initPglite(st: DbState) {
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const dir = path.resolve(env.dataDir, "pg");
  fs.mkdirSync(dir, { recursive: true });
  const pg = new PGlite(dir);
  try {
    await pg.waitReady;
    const raw = drizzlePglite(pg, { schema });
    await migrate(raw, { migrationsFolder: path.resolve("db/migrations") });
    const { DEFAULT_PLANS } = await import("@/lib/plans");
    for (const p of DEFAULT_PLANS) {
      await raw.insert(schema.planDefinitions).values(p).onConflictDoUpdate({
        target: schema.planDefinitions.id,
        set: { name: p.name, priceMonthlyUsd: p.priceMonthlyUsd, maxCompetitors: p.maxCompetitors, maxPages: p.maxPages, minFrequency: p.minFrequency, historyDays: p.historyDays, features: p.features, sortOrder: p.sortOrder },
      });
    }
    st.pg = pg;
  } catch (e) {
    try { await pg.close(); } catch { /* already dead */ }
    throw e;
  }
}

function ensureReady(): Promise<void> {
  const st = state();
  if (st.pg) return Promise.resolve();
  if (!st.ready) {
    st.ready = (async () => {
      // A just-killed server on Windows can still hold the data folder for a few seconds: retry with backoff before giving up.
      let last: unknown;
      for (let i = 0; i < 4; i++) {
        try { return await initPglite(st); } catch (e) { last = e; await new Promise((r) => setTimeout(r, 1000 * 2 ** i)); }
      }
      throw last;
    })().catch((e) => {
      st.ready = undefined; // do not cache a failure
      throw e;
    });
  }
  return st.ready;
}

function lazyPglite(): PGlite {
  const st = state();
  return new Proxy({} as PGlite, {
    get(_t, k) {
      if (k === "then") return undefined;
      return async (...a: unknown[]) => {
        await ensureReady();
        const pg = st.pg as unknown as Record<string | symbol, unknown>;
        const v = pg[k];
        return typeof v === "function" ? (v as (...x: unknown[]) => unknown).apply(pg, a) : v;
      };
    },
  });
}

export function getDb(): Db {
  const st = state();
  if (st.db) return st.db;
  let db: Db;
  if (env.databaseUrl) {
    const sql = postgres(env.databaseUrl, { max: 10 });
    db = drizzlePg(sql, { schema });
  } else {
    db = drizzlePglite(lazyPglite(), { schema });
  }
  st.db = db;
  return db;
}

export { schema };
