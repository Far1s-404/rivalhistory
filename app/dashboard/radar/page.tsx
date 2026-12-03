import Link from "next/link";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { DemoBadge } from "@/components/demo-badge";
import { requireUser } from "@/lib/session";
import { getOrCreateWorkspace } from "@/lib/workspace";
import { getDb, schema } from "@/db/client";
import { Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";

const WINDOWS = [7, 30, 90] as const;

export default async function RadarPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const session = await requireUser();
  const workspace = await getOrCreateWorkspace(session.user.id, session.user.name);
  const { days } = await searchParams;
  const windowDays = WINDOWS.includes(Number(days) as 7 | 30 | 90) ? Number(days) : 30;
  const since = new Date(Date.now() - windowDays * 24 * 3600 * 1000);
  const db = getDb();

  const changes = await db
    .select({
      id: schema.detectedChanges.id,
      category: schema.detectedChanges.category,
      summary: schema.detectedChanges.summary,
      importance: schema.detectedChanges.importanceScore,
      detectedAt: schema.detectedChanges.detectedAt,
      competitorId: schema.monitoredPages.competitorId,
      competitorName: schema.competitors.name,
      demo: sql<boolean>`${schema.competitors.metadata}->>'demo' = '1'`,
    })
    .from(schema.detectedChanges)
    .innerJoin(schema.monitoredPages, eq(schema.detectedChanges.pageId, schema.monitoredPages.id))
    .innerJoin(schema.competitors, eq(schema.monitoredPages.competitorId, schema.competitors.id))
    .where(and(eq(schema.detectedChanges.workspaceId, workspace.id), gte(schema.detectedChanges.detectedAt, since)))
    .orderBy(desc(schema.detectedChanges.detectedAt))
    .limit(500);

  const byCategory = new Map<string, number>();
  const byCompetitor = new Map<string, { name: string; demo: boolean; count: number; topImportance: number }>();
  for (const c of changes) {
    byCategory.set(c.category, (byCategory.get(c.category) || 0) + 1);
    const cur = byCompetitor.get(c.competitorId) || { name: c.competitorName, demo: c.demo, count: 0, topImportance: 0 };
    cur.count++;
    cur.topImportance = Math.max(cur.topImportance, c.importance);
    byCompetitor.set(c.competitorId, cur);
  }
  const categories = [...byCategory.entries()].sort((a, b) => b[1] - a[1]);
  const maxCat = categories[0]?.[1] || 1;
  const competitors = [...byCompetitor.entries()].sort((a, b) => b[1].count - a[1].count);
  const pricingMoves = changes.filter((c) => c.category === "pricing").slice(0, 10);
  const featureMoves = changes.filter((c) => c.category === "feature").slice(0, 10);
  const positioningMoves = changes.filter((c) => ["headline", "marketing_message", "cta"].includes(c.category)).slice(0, 10);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h1 className="text-lg font-semibold tracking-tight">Market Radar</h1>
          <p className="text-sm text-[var(--color-muted-foreground)]">
            Aggregated movement across your monitored competitors, computed from detected changes.
          </p>
        </div>
        <div className="flex gap-1">
          {WINDOWS.map((w) => (
            <Link key={w} href={`/dashboard/radar?days=${w}`}
              className={`rounded-md px-2.5 py-1 text-xs ${w === windowDays ? "bg-[var(--color-accent)] text-[var(--color-accent-foreground)]" : "border border-[var(--color-border)] text-[var(--color-muted-foreground)] hover:text-foreground"}`}>
              {w}d
            </Link>
          ))}
        </div>
      </div>

      {changes.length === 0 ? (
        <Card className="p-8 text-center text-sm text-[var(--color-muted-foreground)]">
          No changes detected in the last {windowDays} days. The radar fills in as monitored pages change.
        </Card>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            <Card className="p-4">
              <h2 className="text-sm font-semibold">Changes by category</h2>
              <div className="mt-2 flex flex-col gap-1.5">
                {categories.map(([cat, count]) => (
                  <div key={cat} className="flex items-center gap-2 text-xs">
                    <span className="w-32 shrink-0 truncate capitalize text-[var(--color-muted-foreground)]">{cat.replace("_", " ")}</span>
                    <div className="h-2 flex-1 rounded-sm" style={{ background: "var(--color-muted)" }}>
                      <div className="h-2 rounded-sm" style={{ width: `${Math.max(3, (count / maxCat) * 100)}%`, background: "var(--color-accent)" }} />
                    </div>
                    <span className="w-6 shrink-0 text-right tabular-nums">{count}</span>
                  </div>
                ))}
              </div>
            </Card>
            <Card className="p-4">
              <h2 className="text-sm font-semibold">Most active competitors</h2>
              <div className="mt-2 flex flex-col gap-1.5">
                {competitors.map(([id, c]) => (
                  <div key={id} className="flex items-center gap-2 text-sm">
                    <Link href={`/dashboard/competitors/${id}`} className="hover:underline">{c.name}</Link><DemoBadge show={c.demo} />
                    <span className="text-xs text-[var(--color-muted-foreground)]">{c.count} {c.count === 1 ? "change" : "changes"}</span>
                    <span className="ml-auto text-xs text-[var(--color-muted-foreground)]">peak importance {Math.round(c.topImportance)}</span>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <div className="grid gap-3 lg:grid-cols-3">
            {[
              { title: "Pricing moves", items: pricingMoves },
              { title: "Feature moves", items: featureMoves },
              { title: "Positioning shifts", items: positioningMoves },
            ].map((col) => (
              <Card key={col.title} className="p-4">
                <h2 className="text-sm font-semibold">{col.title}</h2>
                {col.items.length === 0 ? (
                  <p className="mt-2 text-xs text-[var(--color-muted-foreground)]">None in this window.</p>
                ) : (
                  <ul className="mt-2 flex flex-col gap-2">
                    {col.items.map((c) => (
                      <li key={c.id} className="text-xs">
                        <span className="font-medium">{c.competitorName}</span><DemoBadge show={c.demo} />{" "}
                        <span className="text-[var(--color-muted-foreground)]">{c.detectedAt.toISOString().slice(0, 10)}</span>
                        <span className="block">{c.summary}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
