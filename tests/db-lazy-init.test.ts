import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sql } from "drizzle-orm";

describe("lazy db init", () => {
  it("opens+migrates on first query, shares one init, retries after a failed init", async () => {
    const repo = process.cwd();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rh-lazy-"));
    process.env.DATA_DIR = dir;
    delete process.env.DATABASE_URL;
    const { getDb } = await import("@/db/client");
    const db = getDb();
    expect(getDb()).toBe(db);
    expect(fs.existsSync(path.join(dir, "pg"))).toBe(false); // nothing opened yet

    // failed init (migrations folder missing): rejects, is not cached
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "rh-empty-"));
    process.chdir(empty);
    await expect(db.execute(sql`select 1`)).rejects.toBeTruthy();
    process.chdir(repo);

    // retry in the same process succeeds; two concurrent first queries share one init
    const [a, b] = await Promise.all([
      db.execute(sql`select count(*)::int as n from plan_definition`),
      db.execute(sql`select count(*)::int as n from "session"`),
    ]);
    expect((a as unknown as { rows: { n: number }[] }).rows[0].n).toBeGreaterThan(0);
    expect((b as unknown as { rows: { n: number }[] }).rows[0].n).toBe(0);
    expect(getDb()).toBe(db);
  }, 60000);
});
