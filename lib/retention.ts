/**
 * Storage numbers and image retention.
 * Rule (default 90 days, adjustable per workspace): every version keeps its screenshots for N days;
 * after that only the newest version of each month, per page, keeps them. Only screenshots are ever
 * removed. Extracted prices and text, change records, raw page copies and product thumbnails stay.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { deleteAsset } from "@/lib/storage";
import { logger } from "@/lib/logger";

export const RETENTION_OPTIONS = [30, 90, 180, 365] as const;
export const DEFAULT_RETENTION_DAYS = 90;
const SHOT_KINDS = ["screenshot_desktop", "screenshot_mobile", "screenshot_full"] as const;

export interface StorageSummary {
  screenshotBytes: number;
  rawPageBytes: number;
  thumbnailBytes: number;
  totalBytes: number;
  versions: number;
  screenshots: number;
  thumbnails: number;
  removable: { screenshots: number; bytes: number }; // would be removed by the next retention run
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

/** Snapshot ids whose screenshots retention would remove: older than the cutoff and not the newest of their page-month. */
async function removableSnapshotIds(workspaceId: string, retentionDays: number, now: Date): Promise<string[]> {
  const db = getDb();
  const cutoff = new Date(now.getTime() - retentionDays * 86_400_000);
  const rows = await db.select({ id: schema.snapshots.id, pageId: schema.snapshots.pageId, capturedAt: schema.snapshots.capturedAt })
    .from(schema.snapshots)
    .where(eq(schema.snapshots.workspaceId, workspaceId));
  const newest = new Map<string, { id: string; t: number }>();
  for (const r of rows) {
    const k = `${r.pageId}:${r.capturedAt.toISOString().slice(0, 7)}`;
    const cur = newest.get(k);
    if (!cur || r.capturedAt.getTime() > cur.t) newest.set(k, { id: r.id, t: r.capturedAt.getTime() });
  }
  const keep = new Set([...newest.values()].map((v) => v.id));
  return rows.filter((r) => r.capturedAt < cutoff && !keep.has(r.id)).map((r) => r.id);
}

export async function storageSummary(workspaceId: string, retentionDays: number | null, now = new Date()): Promise<StorageSummary> {
  const db = getDb();
  const assets = await db.select({
    kind: schema.snapshotAssets.kind, bytes: sql<number>`coalesce(sum(${schema.snapshotAssets.byteSize}), 0)`, n: sql<number>`count(*)`,
  }).from(schema.snapshotAssets)
    .innerJoin(schema.snapshots, eq(schema.snapshotAssets.snapshotId, schema.snapshots.id))
    .where(eq(schema.snapshots.workspaceId, workspaceId))
    .groupBy(schema.snapshotAssets.kind);
  let screenshotBytes = 0, rawPageBytes = 0, screenshots = 0;
  for (const a of assets) {
    if ((SHOT_KINDS as readonly string[]).includes(a.kind)) { screenshotBytes += Number(a.bytes); screenshots += Number(a.n); }
    else rawPageBytes += Number(a.bytes);
  }
  const [v] = await db.select({ n: sql<number>`count(*)` }).from(schema.snapshots).where(eq(schema.snapshots.workspaceId, workspaceId));
  // thumbnails are shared by key across versions: count each stored file once
  const thumbs = await db.select({ key: schema.pricingHistory.thumbKey, bytes: schema.pricingHistory.thumbBytes })
    .from(schema.pricingHistory)
    .innerJoin(schema.pricingPlans, eq(schema.pricingHistory.planId, schema.pricingPlans.id))
    .where(eq(schema.pricingPlans.workspaceId, workspaceId));
  const seen = new Map<string, number>();
  for (const t of thumbs) if (t.key && !seen.has(t.key)) seen.set(t.key, t.bytes ?? 0);
  const thumbnailBytes = [...seen.values()].reduce((a, b) => a + b, 0);

  let removable = { screenshots: 0, bytes: 0 };
  if (retentionDays) {
    const ids = await removableSnapshotIds(workspaceId, retentionDays, now);
    if (ids.length > 0) {
      const [r] = await db.select({ bytes: sql<number>`coalesce(sum(${schema.snapshotAssets.byteSize}), 0)`, n: sql<number>`count(*)` })
        .from(schema.snapshotAssets)
        .where(and(inArray(schema.snapshotAssets.snapshotId, ids), inArray(schema.snapshotAssets.kind, [...SHOT_KINDS])));
      removable = { screenshots: Number(r.n), bytes: Number(r.bytes) };
    }
  }
  return {
    screenshotBytes, rawPageBytes, thumbnailBytes, totalBytes: screenshotBytes + rawPageBytes + thumbnailBytes,
    versions: Number(v.n), screenshots, thumbnails: seen.size, removable,
  };
}

/** Removes screenshots per the rule above. Returns how many files and bytes were freed. */
export async function applyRetention(workspaceId: string, retentionDays: number | null, now = new Date()) {
  if (!retentionDays) return { removed: 0, bytes: 0 };
  const db = getDb();
  const ids = await removableSnapshotIds(workspaceId, retentionDays, now);
  let removed = 0, bytes = 0;
  for (let i = 0; i < ids.length; i += 200) {
    const batch = ids.slice(i, i + 200);
    const rows = await db.select().from(schema.snapshotAssets)
      .where(and(inArray(schema.snapshotAssets.snapshotId, batch), inArray(schema.snapshotAssets.kind, [...SHOT_KINDS])));
    if (rows.length === 0) continue;
    await db.delete(schema.snapshotAssets).where(inArray(schema.snapshotAssets.id, rows.map((r) => r.id)));
    for (const r of rows) {
      // keys are content-addressed: only delete the file when no other record still points at it
      const [still] = await db.select({ id: schema.snapshotAssets.id }).from(schema.snapshotAssets).where(eq(schema.snapshotAssets.storageKey, r.storageKey)).limit(1);
      if (!still) { await deleteAsset(r.storageKey); bytes += Number(r.byteSize); }
      removed++;
    }
  }
  if (removed > 0) logger.info({ workspaceId, removed, bytes, retentionDays }, "retention removed old screenshots");
  return { removed, bytes };
}

export async function runRetentionForAll(now = new Date()) {
  const db = getDb();
  const ws = await db.select({ id: schema.workspaces.id, days: schema.workspaces.imageRetentionDays }).from(schema.workspaces).limit(500);
  for (const w of ws) {
    try { await applyRetention(w.id, w.days, now); } catch (e) { logger.warn({ workspaceId: w.id, err: String(e) }, "retention failed"); }
  }
}
