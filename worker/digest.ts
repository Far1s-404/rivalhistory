/**
 * Email digest job: for each member whose email preference is daily/weekly,
 * send one email with the changes detected in their workspace since the last
 * digest. Idempotent per period via a marker notification (channel=email,
 * dedupKey digest-<userId>-<periodStart>). Honest: with SMTP unconfigured the
 * job completes without sending and logs that fact.
 */
import { and, desc, eq, gte, like } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { sendEmail } from "@/lib/email";
import { emailConfigured } from "@/lib/env";
import { logger } from "@/lib/logger";

const PERIOD_MS: Record<string, number> = {
  daily: 24 * 3600 * 1000,
  weekly: 7 * 24 * 3600 * 1000,
};

export async function handleSendDigest() {
  const db = getDb();
  const prefs = await db.select().from(schema.notificationPreferences)
    .where(and(eq(schema.notificationPreferences.channel, "email"), eq(schema.notificationPreferences.enabled, true)));
  const results: { userId: string; sent: boolean; reason?: string }[] = [];

  for (const pref of prefs) {
    const periodMs = PERIOD_MS[pref.digest];
    if (!periodMs) continue; // instant handled at detection time; off/monthly skipped
    const [user] = await db.select().from(schema.users).where(eq(schema.users.id, pref.userId)).limit(1);
    if (!user) continue;

    // last digest marker
    const markers = await db.select().from(schema.notifications)
      .where(and(eq(schema.notifications.userId, pref.userId), eq(schema.notifications.channel, "email"), like(schema.notifications.dedupKey, "digest-%")))
      .orderBy(desc(schema.notifications.createdAt)).limit(1);
    const lastSent = markers[0]?.createdAt ?? null;
    if (lastSent && Date.now() - lastSent.getTime() < periodMs) continue; // not due yet

    const since = lastSent ?? new Date(Date.now() - periodMs);
    const changes = await db.select({
      id: schema.detectedChanges.id,
      summary: schema.detectedChanges.summary,
      category: schema.detectedChanges.category,
      importanceScore: schema.detectedChanges.importanceScore,
      createdAt: schema.detectedChanges.detectedAt,
      pageId: schema.detectedChanges.pageId,
    }).from(schema.detectedChanges)
      .where(and(eq(schema.detectedChanges.workspaceId, pref.workspaceId), gte(schema.detectedChanges.detectedAt, since), gte(schema.detectedChanges.importanceScore, pref.minImportance)))
      .orderBy(desc(schema.detectedChanges.importanceScore)).limit(50);

    if (changes.length === 0) {
      results.push({ userId: pref.userId, sent: false, reason: "no changes in period" });
      continue;
    }
    if (!emailConfigured()) {
      logger.warn({ userId: pref.userId }, "digest due but SMTP not configured");
      results.push({ userId: pref.userId, sent: false, reason: "smtp not configured" });
      continue;
    }

    const [ws] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, pref.workspaceId)).limit(1);
    const lines = changes.map((c) => `- [${c.category}, importance ${c.importanceScore}] ${c.summary}`);
    const r = await sendEmail(
      user.email,
      `RivalHistory ${pref.digest} digest: ${changes.length} change${changes.length > 1 ? "s" : ""} in ${ws?.name ?? "your workspace"}`,
      `Changes detected since ${since.toUTCString()}:\n\n${lines.join("\n")}\n\nOpen the dashboard for full evidence and side-by-side captures.`,
    );
    if (r.sent) {
      await db.insert(schema.notifications).values({
        workspaceId: pref.workspaceId,
        userId: pref.userId,
        channel: "email",
        title: `${pref.digest} digest sent`,
        body: `${changes.length} changes included`,
        dedupKey: `digest-${pref.userId}-${new Date().toISOString().slice(0, 10)}-${pref.digest}`,
      }).onConflictDoNothing();
      results.push({ userId: pref.userId, sent: true });
    } else {
      results.push({ userId: pref.userId, sent: false, reason: r.reason ?? "send failed" });
    }
  }
  return results;
}
