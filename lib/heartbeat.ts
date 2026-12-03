/**
 * Weekly heartbeat. Every workspace gets one short summary per week, on by
 * default, even when nothing changed: "3 competitors, 12 pages, 84 checks this
 * week. Nothing material changed." It proves the monitoring ran. It is stored
 * as an in-app notification (no email needed); the email copy goes out only
 * when SMTP is configured. Failed checks are always reported, never hidden.
 */
import { and, desc, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { sendEmail } from "@/lib/email";
import { emailConfigured } from "@/lib/env";
import { logger } from "@/lib/logger";

export const HEARTBEAT_MS = 7 * 24 * 3600_000;
const MAX_PER_COMPETITOR = 4;

export interface CompetitorWeek {
  name: string;
  checks: number;
  failed: number;
  changes: string[];
  changeCount: number;
}

export interface WeeklySummary {
  competitors: number;
  pages: number;
  checks: number;
  failedChecks: number;
  changeCount: number;
  perCompetitor: CompetitorWeek[];
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** Pure formatter: turns counts into the headline and body shown in-app and in email. */
export function formatSummary(s: WeeklySummary, periodLabel: string): { title: string; body: string } {
  const head = `${plural(s.competitors, "competitor")}, ${plural(s.pages, "page")}, ${plural(s.checks, "check")} this week.`;
  const lines: string[] = [];
  if (s.checks === 0) {
    lines.push(`${head} No checks ran this week${s.pages === 0 ? " because no pages are being checked right now (none added yet, or they are paused or demo pages)" : ", so we cannot say whether anything changed"}.`);
  } else if (s.changeCount === 0 && s.failedChecks === 0) {
    lines.push(`${head} Nothing material changed.`);
  } else if (s.changeCount === 0) {
    lines.push(`${head} Nothing changed in the checks that worked.`);
  } else {
    lines.push(`${head} ${plural(s.changeCount, "change")} detected.`);
  }
  if (s.failedChecks > 0) {
    const who = s.perCompetitor.filter((c) => c.failed > 0).map((c) => `${c.name} ${c.failed}`).join(", ");
    lines.push(`${s.failedChecks} of ${s.checks} checks failed (${who}). Those pages were not fully checked, so this is not a clean week.`);
  }
  for (const c of s.perCompetitor.filter((c) => c.changeCount > 0)) {
    lines.push("", `${c.name}: ${plural(c.changeCount, "change")}`);
    for (const t of c.changes) lines.push(`- ${t}`);
    if (c.changeCount > c.changes.length) lines.push(`- and ${c.changeCount - c.changes.length} more`);
  }
  return { title: `Weekly summary, ${periodLabel}`, body: lines.join("\n") };
}

export async function buildWeeklySummary(workspaceId: string, start: Date, end: Date): Promise<WeeklySummary> {
  const db = getDb();
  const comps = await db.select({ id: schema.competitors.id, name: schema.competitors.name })
    .from(schema.competitors)
    .where(and(eq(schema.competitors.workspaceId, workspaceId), isNull(schema.competitors.archivedAt)));
  const ids = comps.map((c) => c.id);
  const per = new Map<string, CompetitorWeek>(comps.map((c) => [c.id, { name: c.name, checks: 0, failed: 0, changes: [], changeCount: 0 }]));
  if (ids.length === 0) return { competitors: 0, pages: 0, checks: 0, failedChecks: 0, changeCount: 0, perCompetitor: [] };

  const pages = await db.select({ id: schema.monitoredPages.id, competitorId: schema.monitoredPages.competitorId })
    .from(schema.monitoredPages)
    .where(and(eq(schema.monitoredPages.workspaceId, workspaceId), eq(schema.monitoredPages.status, "active"), inArray(schema.monitoredPages.competitorId, ids)));
  const pageOwner = new Map(pages.map((p) => [p.id, p.competitorId]));

  // a check = one crawl attempt; failed = the attempt recorded an error
  const attempts = await db.select({
    pageId: schema.crawlJobs.pageId, error: schema.crawlAttempts.error, httpStatus: schema.crawlAttempts.httpStatus,
  }).from(schema.crawlAttempts)
    .innerJoin(schema.crawlJobs, eq(schema.crawlAttempts.jobId, schema.crawlJobs.id))
    .where(and(eq(schema.crawlJobs.workspaceId, workspaceId), gte(schema.crawlAttempts.startedAt, start), lt(schema.crawlAttempts.startedAt, end)));
  let checks = 0, failedChecks = 0;
  for (const a of attempts) {
    const comp = a.pageId ? pageOwner.get(a.pageId) : undefined;
    const row = comp ? per.get(comp) : undefined;
    if (!row) continue; // attempt for a page no longer watched
    const failed = !!a.error || (a.httpStatus !== null && a.httpStatus >= 400);
    checks++; row.checks++;
    if (failed) { failedChecks++; row.failed++; }
  }

  const changes = await db.select({ summary: schema.detectedChanges.summary, pageId: schema.detectedChanges.pageId, score: schema.detectedChanges.importanceScore })
    .from(schema.detectedChanges)
    .where(and(eq(schema.detectedChanges.workspaceId, workspaceId), gte(schema.detectedChanges.detectedAt, start), lt(schema.detectedChanges.detectedAt, end)))
    .orderBy(desc(schema.detectedChanges.importanceScore));
  const pageToComp = new Map<string, string>();
  const allPages = await db.select({ id: schema.monitoredPages.id, competitorId: schema.monitoredPages.competitorId })
    .from(schema.monitoredPages).where(and(eq(schema.monitoredPages.workspaceId, workspaceId), inArray(schema.monitoredPages.competitorId, ids)));
  for (const p of allPages) pageToComp.set(p.id, p.competitorId);
  let changeCount = 0;
  for (const c of changes) {
    const row = per.get(pageToComp.get(c.pageId) ?? "");
    if (!row) continue;
    changeCount++; row.changeCount++;
    if (row.changes.length < MAX_PER_COMPETITOR) row.changes.push(c.summary);
  }
  return {
    competitors: comps.length, pages: pages.length, checks, failedChecks, changeCount,
    perCompetitor: [...per.values()].sort((a, b) => b.changeCount - a.changeCount || a.name.localeCompare(b.name)),
  };
}

const fmtDay = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** Writes the summary for every member of a workspace. Idempotent per member and period via dedupKey. */
export async function deliverHeartbeat(workspaceId: string, start: Date, end: Date, dedupKey: string, opts: { emailCopy?: boolean; onlyUserId?: string } = {}) {
  const db = getDb();
  const summary = await buildWeeklySummary(workspaceId, start, end);
  const { title, body } = formatSummary(summary, `${fmtDay(start)} to ${fmtDay(end)}`);
  const members = await db.select({ userId: schema.workspaceMembers.userId, email: schema.users.email })
    .from(schema.workspaceMembers).innerJoin(schema.users, eq(schema.workspaceMembers.userId, schema.users.id))
    .where(eq(schema.workspaceMembers.workspaceId, workspaceId));
  let created = 0, emailed = 0;
  for (const m of members) {
    if (opts.onlyUserId && m.userId !== opts.onlyUserId) continue;
    const [existing] = await db.select({ id: schema.notifications.id }).from(schema.notifications)
      .where(and(eq(schema.notifications.userId, m.userId), eq(schema.notifications.channel, "in_app"), eq(schema.notifications.dedupKey, dedupKey))).limit(1);
    if (existing) continue;
    const [row] = await db.insert(schema.notifications).values({
      workspaceId, userId: m.userId, channel: "in_app", title, body, dedupKey,
    }).returning();
    const inserted = [row];
    created++;
    if (opts.emailCopy === false || !emailConfigured()) continue;
    const [pref] = await db.select().from(schema.notificationPreferences)
      .where(and(eq(schema.notificationPreferences.userId, m.userId), eq(schema.notificationPreferences.channel, "email"))).limit(1);
    if (pref && (!pref.enabled || pref.digest === "off")) continue;
    try {
      const r = await sendEmail(m.email, title, `${body}\n\nOpen RivalHistory for evidence and side-by-side captures.`);
      if (r.sent) {
        emailed++;
        await db.update(schema.notifications).set({ sentAt: new Date() }).where(eq(schema.notifications.id, inserted[0].id));
      }
    } catch (e) {
      logger.warn({ userId: m.userId, err: String(e) }, "heartbeat email failed (in-app copy kept)");
    }
  }
  return { summary, title, body, created, emailed };
}

/** Worker hook: a workspace is due when it is at least a week old and has had no heartbeat for a week. */
export async function runDueHeartbeats(now = new Date()): Promise<{ delivered: number; skipped: number }> {
  const db = getDb();
  const workspaces = await db.select({ id: schema.workspaces.id, createdAt: schema.workspaces.createdAt }).from(schema.workspaces).limit(500);
  let delivered = 0, skipped = 0;
  for (const ws of workspaces) {
    if (now.getTime() - ws.createdAt.getTime() < HEARTBEAT_MS) { skipped++; continue; }
    const [last] = await db.select({ createdAt: schema.notifications.createdAt }).from(schema.notifications)
      .where(and(eq(schema.notifications.workspaceId, ws.id), sql`${schema.notifications.dedupKey} like 'heartbeat-%'`))
      .orderBy(desc(schema.notifications.createdAt)).limit(1);
    if (last && now.getTime() - last.createdAt.getTime() < HEARTBEAT_MS - 3600_000) { skipped++; continue; }
    try {
      const start = new Date(now.getTime() - HEARTBEAT_MS);
      await deliverHeartbeat(ws.id, start, now, `heartbeat-${now.toISOString().slice(0, 10)}`);
      delivered++;
    } catch (e) {
      logger.warn({ workspaceId: ws.id, err: String(e) }, "heartbeat failed");
    }
  }
  return { delivered, skipped };
}
