import Link from "next/link";
import { and, count, desc, eq, gte, isNull, lt, ne, sql } from "drizzle-orm";
import { DemoBadge } from "@/components/demo-badge";
import { requireUser } from "@/lib/session";
import { getOrCreateWorkspace } from "@/lib/workspace";
import { getDb, schema } from "@/db/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FirstRun } from "@/components/first-run";
import { DemoLoadButton } from "@/components/demo-controls";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await requireUser();
  const workspace = await getOrCreateWorkspace(session.user.id, session.user.name);
  const db = getDb();

  const [competitorCount] = await db
    .select({ n: count() })
    .from(schema.competitors)
    .where(and(eq(schema.competitors.workspaceId, workspace.id), isNull(schema.competitors.archivedAt)));
  const [pageCount] = await db
    .select({ n: count() })
    .from(schema.monitoredPages)
    .where(and(eq(schema.monitoredPages.workspaceId, workspace.id), ne(schema.monitoredPages.status, "paused")));
  const [changeCount] = await db
    .select({ n: count() })
    .from(schema.detectedChanges)
    .where(eq(schema.detectedChanges.workspaceId, workspace.id));
  const [highImpact] = await db
    .select({ n: count() })
    .from(schema.detectedChanges)
    .where(and(eq(schema.detectedChanges.workspaceId, workspace.id), gte(schema.detectedChanges.importanceScore, 70)));
  const [errorPages] = await db
    .select({ n: count() })
    .from(schema.monitoredPages)
    .where(and(eq(schema.monitoredPages.workspaceId, workspace.id), eq(schema.monitoredPages.status, "error")));

  const recentChanges = await db
    .select({
      id: schema.detectedChanges.id,
      summary: schema.detectedChanges.summary,
      category: schema.detectedChanges.category,
      importance: schema.detectedChanges.importanceScore,
      detectedAt: schema.detectedChanges.detectedAt,
      pageUrl: schema.monitoredPages.url,
      competitorName: schema.competitors.name,
      demo: sql<boolean>`${schema.competitors.metadata}->>'demo' = '1'`,
    })
    .from(schema.detectedChanges)
    .innerJoin(schema.monitoredPages, eq(schema.detectedChanges.pageId, schema.monitoredPages.id))
    .innerJoin(schema.competitors, eq(schema.monitoredPages.competitorId, schema.competitors.id))
    .where(eq(schema.detectedChanges.workspaceId, workspace.id))
    .orderBy(desc(schema.detectedChanges.detectedAt))
    .limit(10);

  const stats = [
    { label: "Competitors", value: competitorCount.n, href: "/dashboard/competitors" },
    { label: "Pages we watch", value: pageCount.n, href: "/dashboard/competitors" },
    { label: "Changes detected", value: changeCount.n, href: "/dashboard/activity" },
    { label: "High-impact", value: highImpact.n, href: "/dashboard/activity" },
  ];

  const healthy = pageCount.n === 0 ? null : pageCount.n - errorPages.n;

  if (competitorCount.n === 0) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col justify-center gap-6">
        <div className="text-center">
          <h1 className="text-2xl font-semibold tracking-tight">Watch your first competitor</h1>
          <p className="mt-2 text-sm text-[var(--color-muted-foreground)]">
            Paste their website. We find their pricing and product pages and start watching, no setup needed.
          </p>
        </div>
        <FirstRun />
        <div className="mt-6 flex flex-col items-center gap-2 text-center">
          <p className="text-xs text-[var(--color-muted-foreground)]">Want to look around first? Demo data adds three fictional competitors with about 8 weeks of history, marked Demo, removable in one click.</p>
          <DemoLoadButton />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">Overview</h1>
        <p className="text-sm text-[var(--color-muted-foreground)]">{workspace.name}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <Link key={s.label} href={s.href}>
            <Card className="transition-colors hover:bg-[var(--color-muted)]">
              <CardHeader className="pb-1"><CardDescription>{s.label}</CardDescription></CardHeader>
              <CardContent><p className="text-2xl font-semibold tabular-nums">{s.value}</p></CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Monitoring health</CardTitle>
            <CardDescription>Pages we check on their schedule</CardDescription>
          </CardHeader>
          <CardContent>
            {healthy === null ? (
              <p className="text-sm text-[var(--color-muted-foreground)]">
                No pages watched yet. <Link className="text-[var(--color-accent)] hover:underline" href="/dashboard/competitors/new">Add your first competitor</Link> to start.
              </p>
            ) : (
              <p className="text-sm">
                <span className="text-[var(--color-success)] font-medium">{healthy} healthy</span>
                {errorPages.n > 0 && <span className="text-[var(--color-destructive)] font-medium"> · {errorPages.n} failing</span>}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent competitor activity</CardTitle>
            <CardDescription>Latest meaningful changes</CardDescription>
          </CardHeader>
          <CardContent>
            {recentChanges.length === 0 ? (
              <p className="text-sm text-[var(--color-muted-foreground)]">No changes detected yet. They appear here after monitoring runs.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {recentChanges.map((c) => (
                  <li key={c.id} className="flex items-start justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <span className="font-medium">{c.competitorName}</span><DemoBadge show={c.demo} />
                      <span className="text-[var(--color-muted-foreground)]"> - {c.summary}</span>
                    </div>
                    <span className="shrink-0 text-xs text-[var(--color-muted-foreground)] tabular-nums">
                      {new Date(c.detectedAt).toLocaleDateString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
