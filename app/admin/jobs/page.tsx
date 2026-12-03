import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { requireAdmin } from "@/lib/admin";
import { getDb, schema } from "@/db/client";
import { Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";

const STATUSES = ["all", "queued", "running", "retrying", "failed", "dead", "succeeded"] as const;

export default async function AdminJobsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireAdmin();
  const { status } = await searchParams;
  const filter = STATUSES.includes(status as never) ? status : "all";
  const db = getDb();
  const jobs = await db.select().from(schema.queueJobs)
    .where(filter === "all" ? undefined : eq(schema.queueJobs.status, filter as never))
    .orderBy(desc(schema.queueJobs.createdAt)).limit(100);

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Job queue</h1>
        <Link href="/admin" className="text-sm text-[var(--color-accent)] hover:underline">Back to admin</Link>
      </div>
      <nav className="flex gap-1 border-b">
        {STATUSES.map((s) => (
          <Link key={s} href={`/admin/jobs?status=${s}`}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${filter === s ? "border-[var(--color-accent)] font-medium" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            {s}
          </Link>
        ))}
      </nav>
      <Card className="divide-y p-0">
        {jobs.length === 0 && <p className="px-4 py-6 text-sm text-muted-foreground">No jobs with this status.</p>}
        {jobs.map((j) => (
          <div key={j.id} className="flex items-center gap-3 px-4 py-2.5 text-xs">
            <span className={`w-16 shrink-0 font-medium ${j.status === "failed" || j.status === "dead" ? "text-[var(--color-destructive)]" : j.status === "succeeded" ? "text-[var(--color-success)]" : "text-[var(--color-warning)]"}`}>{j.status}</span>
            <span className="w-28 shrink-0">{j.type}</span>
            <span className="shrink-0 text-muted-foreground">try {j.attempts}/{j.maxAttempts}</span>
            <span className="flex-1 truncate text-muted-foreground" title={j.lastError ?? JSON.stringify(j.payload)}>{j.lastError ?? JSON.stringify(j.payload)}</span>
            <span className="shrink-0 text-muted-foreground">{new Date(j.createdAt).toLocaleString()}</span>
          </div>
        ))}
      </Card>
    </main>
  );
}
