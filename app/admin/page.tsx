import Link from "next/link";
import { count, desc, eq, gte, sql, sum } from "drizzle-orm";
import { requireAdmin } from "@/lib/admin";
import { getDb, schema } from "@/db/client";
import { env } from "@/lib/env";
import { Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";

function fmtBytes(n: number) {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)} GB`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)} MB`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)} KB`;
  return `${n} B`;
}

export default async function AdminPage() {
  await requireAdmin();
  const db = getDb();
  const day = new Date(Date.now() - 24 * 3600 * 1000);
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);

  const [users] = await db.select({ n: count() }).from(schema.users);
  const [workspaces] = await db.select({ n: count() }).from(schema.workspaces);
  const [competitors] = await db.select({ n: count() }).from(schema.competitors);
  const [pages] = await db.select({ n: count() }).from(schema.monitoredPages);
  const [snapshots] = await db.select({ n: count() }).from(schema.snapshots);
  const [changes] = await db.select({ n: count() }).from(schema.detectedChanges);

  const queueByStatus = await db.select({ status: schema.queueJobs.status, n: count() })
    .from(schema.queueJobs).groupBy(schema.queueJobs.status);
  const q = Object.fromEntries(queueByStatus.map((r) => [r.status, r.n]));
  const failedJobs = await db.select().from(schema.queueJobs)
    .where(eq(schema.queueJobs.status, "failed"))
    .orderBy(desc(schema.queueJobs.createdAt)).limit(10);
  const runningJobs = await db.select().from(schema.queueJobs)
    .where(eq(schema.queueJobs.status, "running"))
    .orderBy(desc(schema.queueJobs.lockedAt)).limit(10);

  const storageByKind = await db.select({ kind: schema.snapshotAssets.kind, bytes: sum(schema.snapshotAssets.byteSize), n: count() })
    .from(schema.snapshotAssets).groupBy(schema.snapshotAssets.kind);
  const totalBytes = storageByKind.reduce((a, r) => a + Number(r.bytes ?? 0), 0);

  const [insights] = await db.select({ n: count() }).from(schema.aiInsights);
  const [aiMessages] = await db.select({ n: count() }).from(schema.aiMessages);
  const aiTokens = await db.select({ q: sum(schema.usageRecords.quantity) }).from(schema.usageRecords)
    .where(eq(schema.usageRecords.kind, "ai_tokens"));
  const crawlsThisMonth = await db.select({ q: sum(schema.usageRecords.quantity) }).from(schema.usageRecords)
    .where(eq(schema.usageRecords.kind, "crawl"));
  const [snapsToday] = await db.select({ n: count() }).from(schema.snapshots).where(gte(schema.snapshots.capturedAt, day));

  const subs = await db.select({ status: schema.subscriptions.status, n: count() })
    .from(schema.subscriptions).groupBy(schema.subscriptions.status);
  const plans = await db.select().from(schema.planDefinitions);

  const audits = await db.select().from(schema.auditLogs).orderBy(desc(schema.auditLogs.createdAt)).limit(30);
  const auditUsers = await db.select({ id: schema.users.id, email: schema.users.email }).from(schema.users);
  const emailOf = new Map(auditUsers.map((u) => [u.id, u.email]));

  const stats = [
    { label: "Users", value: users.n }, { label: "Workspaces", value: workspaces.n },
    { label: "Competitors", value: competitors.n }, { label: "Pages watched", value: pages.n },
    { label: "Versions", value: snapshots.n }, { label: "Changes", value: changes.n },
  ];

  return (
    <main className="mx-auto max-w-6xl space-y-8 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Platform admin</h1>
          <p className="mt-1 text-sm text-muted-foreground">Live data only. Sections that need infrastructure we do not have say so.</p>
        </div>
        <div className="flex gap-4 text-sm">
          <Link href="/admin/users" className="text-[var(--color-accent)] hover:underline">Users</Link>
          <Link href="/admin/workspaces" className="text-[var(--color-accent)] hover:underline">Workspaces</Link>
          <Link href="/admin/jobs" className="text-[var(--color-accent)] hover:underline">Jobs</Link>
          <Link href="/dashboard" className="text-muted-foreground hover:underline">Back to app</Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {stats.map((s) => (
          <Card key={s.label} className="p-3">
            <p className="text-xs text-muted-foreground">{s.label}</p>
            <p className="text-xl font-semibold tabular-nums">{s.value}</p>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="mb-3 text-sm font-medium">Queue &amp; workers</h2>
          <div className="mb-3 grid grid-cols-4 gap-2 text-center text-sm">
            {["queued", "running", "retrying", "failed", "dead", "succeeded"].map((st) => (
              <div key={st} className="rounded-md border p-2">
                <p className="text-xs text-muted-foreground">{st}</p>
                <p className={`text-lg font-semibold tabular-nums ${st === "failed" && (q[st] ?? 0) > 0 ? "text-[var(--color-destructive)]" : ""}`}>{q[st] ?? 0}</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{snapsToday.n} captures in the last 24h. Worker runs in-process with the app in this deployment; Redis/BullMQ path activates with REDIS_URL.</p>
          {runningJobs.length > 0 && (
            <div className="mt-3">
              <p className="mb-1 text-xs font-medium">Running now</p>
              {runningJobs.map((j) => (
                <p key={j.id} className="truncate text-xs text-muted-foreground">{j.type} · worker {j.lockedBy} · since {j.lockedAt ? new Date(j.lockedAt).toLocaleTimeString() : "?"}</p>
              ))}
            </div>
          )}
          {failedJobs.length > 0 && (
            <div className="mt-3">
              <p className="mb-1 text-xs font-medium text-[var(--color-destructive)]">Recent failures</p>
              {failedJobs.map((j) => (
                <p key={j.id} className="truncate text-xs text-muted-foreground" title={j.lastError ?? ""}>{j.type} · {j.lastError ?? "unknown error"}</p>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-4">
          <h2 className="mb-3 text-sm font-medium">Storage</h2>
          <p className="text-2xl font-semibold">{fmtBytes(totalBytes)}</p>
          <div className="mt-2 space-y-1 text-xs text-muted-foreground">
            {storageByKind.map((r) => (
              <p key={r.kind}>{r.kind.replace("_", " ")}: {r.n} files, {fmtBytes(Number(r.bytes ?? 0))}</p>
            ))}
            {storageByKind.length === 0 && <p>No stored captures yet.</p>}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Driver: {env.s3.bucket ? `S3 bucket ${env.s3.bucket}` : "local disk (S3 not configured)"}.</p>
        </Card>

        <Card className="p-4">
          <h2 className="mb-3 text-sm font-medium">AI usage</h2>
          {!env.ai.provider ? (
            <p className="text-sm text-muted-foreground">AI not configured (no AI_PROVIDER). Usage is zero by definition.</p>
          ) : (
            <div className="space-y-1 text-sm">
              <p>{insights.n} change insights · {aiMessages.n} assistant messages</p>
              <p className="text-xs text-muted-foreground">{Number(aiTokens[0]?.q ?? 0).toLocaleString()} tokens recorded · monthly cost cap ${env.ai.monthlyCostLimitUsd}</p>
            </div>
          )}
          <p className="mt-2 text-xs text-muted-foreground">{Number(crawlsThisMonth[0]?.q ?? 0).toLocaleString()} crawls recorded this month.</p>
        </Card>

        <Card className="p-4">
          <h2 className="mb-3 text-sm font-medium">Subscriptions &amp; revenue</h2>
          {plans.length === 0 ? (
            <p className="text-sm text-muted-foreground">No plans seeded yet. Billing provider not connected, so there is no revenue to report.</p>
          ) : (
            <div className="space-y-1 text-sm">
              {plans.map((p) => <p key={p.id}>{p.name}: ${p.priceMonthlyUsd}/mo</p>)}
              <p className="text-xs text-muted-foreground">{subs.map((s) => `${s.status}: ${s.n}`).join(" · ") || "No subscriptions yet"} · no payment provider connected, revenue analytics unavailable</p>
            </div>
          )}
        </Card>
      </div>

      <Card className="p-4">
        <h2 className="mb-3 text-sm font-medium">Recent audit log</h2>
        {audits.length === 0 ? (
          <p className="text-sm text-muted-foreground">No audit entries yet.</p>
        ) : (
          <div className="space-y-1">
            {audits.map((a) => (
              <div key={a.id} className="flex gap-3 text-xs">
                <span className="shrink-0 text-muted-foreground">{new Date(a.createdAt).toLocaleString()}</span>
                <span className="shrink-0 font-medium">{a.action}</span>
                <span className="truncate text-muted-foreground">{a.userId ? emailOf.get(a.userId) ?? a.userId : "system"}</span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <p className="text-xs text-muted-foreground">
        Not built yet: feature flags, abuse-prevention tooling, support inbox. Revenue and infrastructure cost analytics need a payment provider and hosting metrics we do not have in this deployment.
      </p>
    </main>
  );
}
