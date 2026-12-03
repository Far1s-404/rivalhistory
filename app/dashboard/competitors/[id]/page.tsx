import Link from "next/link";
import { DemoBadge, demoSql } from "@/components/demo-badge";
import { notFound } from "next/navigation";
import { and, asc, desc, eq } from "drizzle-orm";
import { requireUser } from "@/lib/session";
import { getOrCreateWorkspace } from "@/lib/workspace";
import { getDb, schema } from "@/db/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AddPageForm, CompetitorActions, PageRow } from "./page-controls";
import { DiscoverPanel } from "./discover-panel";

export const dynamic = "force-dynamic";

export default async function CompetitorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireUser();
  const workspace = await getOrCreateWorkspace(session.user.id, session.user.name);
  const db = getDb();

  const [competitor] = await db
    .select()
    .from(schema.competitors)
    .where(and(eq(schema.competitors.id, id), eq(schema.competitors.workspaceId, workspace.id)))
    .limit(1);
  if (!competitor) notFound();

  const pages = await db
    .select()
    .from(schema.monitoredPages)
    .where(eq(schema.monitoredPages.competitorId, id))
    .orderBy(asc(schema.monitoredPages.createdAt));

  const snapshotCounts = await Promise.all(
    pages.map(async (p) => {
      const rows = await db
        .select({ id: schema.snapshots.id })
        .from(schema.snapshots)
        .where(eq(schema.snapshots.pageId, p.id));
      return [p.id, rows.length] as const;
    })
  );
  const snapCount = new Map(snapshotCounts);

  // products found on this competitor's pricing pages (latest state each)
  const plans = await db.select().from(schema.pricingPlans).where(eq(schema.pricingPlans.competitorId, id));
  const products = await Promise.all(plans.map(async (plan) => {
    const [latest] = await db.select().from(schema.pricingHistory)
      .where(eq(schema.pricingHistory.planId, plan.id))
      .orderBy(desc(schema.pricingHistory.capturedAt)).limit(1);
    return { plan, latest: latest ?? null };
  }));
  const fmt = (amount: number | null, currency: string | null, interval: string | null) => {
    if (amount === null) return "";
    const sym = currency === "USD" ? "$" : currency === "EUR" ? "€" : currency === "GBP" ? "£" : currency ? `${currency} ` : "$";
    const per = interval === "month" ? "/mo" : interval === "year" ? "/yr" : interval === "one_time" ? " one-time" : "";
    return `${sym}${amount}${per}`;
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/dashboard/competitors" className="text-xs text-[var(--color-muted-foreground)] hover:underline">
          &larr; Competitors
        </Link>
        <div className="mt-1 flex items-center gap-3">
          {competitor.faviconUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={competitor.faviconUrl} alt="" className="h-8 w-8 rounded-md border object-contain" />
          )}
          <div>
            <h1 className="text-lg font-semibold tracking-tight">{competitor.name}<DemoBadge show={demoSql(competitor.metadata)} /></h1>
            <a href={competitor.url} target="_blank" rel="noreferrer" className="text-sm text-[var(--color-accent)] hover:underline">
              {competitor.domain}
            </a>
          </div>
        </div>
        {competitor.description && (
          <p className="mt-2 max-w-2xl text-sm text-[var(--color-muted-foreground)]">{competitor.description}</p>
        )}
        <div className="mt-3">
          <CompetitorActions
            id={competitor.id}
            name={competitor.name}
            importance={competitor.importance}
            industry={competitor.industry}
            tags={competitor.tags}
            notes={competitor.notes}
            archived={competitor.archivedAt !== null}
          />
        </div>
      </div>

      {products.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Products &amp; prices</CardTitle>
            <CardDescription>
              Found on the pages we watch. <Link href={`/dashboard/products?competitor=${competitor.id}`} className="text-[var(--color-accent)] hover:underline">Full catalog and history</Link>
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {products.map(({ plan, latest }) => (
              <div key={plan.id} className="rounded-md border p-3">
                <p className="font-medium">{plan.name}</p>
                {latest?.isFreePlan ? (
                  <p className="text-sm font-semibold">Free</p>
                ) : latest && (latest.priceMonthly !== null || latest.priceAnnual !== null) ? (
                  <p className="text-sm font-semibold">
                    {latest.priceMonthly !== null ? fmt(latest.priceMonthly, latest.currency, latest.interval === "one_time" ? "one_time" : latest.interval === "unknown" ? null : "month") : fmt(latest.priceAnnual, latest.currency, latest.interval)}
                  </p>
                ) : (
                  <p className="text-sm text-[var(--color-muted-foreground)]">Pricing unavailable</p>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {products.length === 0 && pages.some((p) => p.lastCrawledAt) && (
        <Card>
          <CardHeader>
            <CardTitle>Products &amp; prices</CardTitle>
            <CardDescription>
              {pages.every((p) => p.status === "error")
                ? "Every page failed to load, so there is nothing to read yet. The reason for each page is listed below."
                : "We checked the pages we watch and none of them states a product price in readable text. Prices shown only in images, behind a login, or as \"contact us\" are never guessed. Add a product or pricing page under Pages we watch to track it."}
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Pages we watch</CardTitle>
          <CardDescription>Each page is checked on its own schedule. The first check runs right after adding.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {pages.length === 0 && (
            <p className="text-sm text-[var(--color-muted-foreground)]">No pages yet. Add the homepage or pricing page below.</p>
          )}
          {pages.map((p) => (
            <PageRow
              key={p.id}
              pageId={p.id}
              url={p.url}
              category={p.category}
              status={p.status}
              frequency={p.frequency}
              versions={snapCount.get(p.id) ?? 0}
              lastCrawledAt={p.lastCrawledAt ? p.lastCrawledAt.toISOString() : null}
              lastError={p.lastError}
              note={p.note}
            />
          ))}
          <AddPageForm competitorId={id} />
          <DiscoverPanel competitorId={id} />
        </CardContent>
      </Card>
    </div>
  );
}
