import Link from "next/link";
import { cookies } from "next/headers";
import { ViewToggle } from "./view-toggle";
import { and, desc, eq, sql } from "drizzle-orm";
import { DemoBadge } from "@/components/demo-badge";
import { requireUser } from "@/lib/session";
import { getOrCreateWorkspace } from "@/lib/workspace";
import { getDb, schema } from "@/db/client";
import { Card } from "@/components/ui/card";
import { normalizePlanName } from "@/lib/pricing/diff";
import { thumbSrc } from "@/lib/images/thumb";

function Thumb({ k, size, name }: { k: string | null; size: "card" | "row"; name: string }) {
  const src = thumbSrc(k);
  const box = size === "card" ? "mb-3 aspect-[4/3] w-full" : "h-10 w-10 shrink-0";
  if (!src)
    return (
      <div className={`${box} flex items-center justify-center rounded-md bg-[var(--color-muted)] text-muted-foreground`} title="This page does not declare a product image" aria-label="No image declared">
        <svg width={size === "card" ? 28 : 16} height={size === "card" ? 28 : 16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="m21 15-5-5L5 21" /></svg>
      </div>
    );
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={name} loading="lazy" className={`${box} rounded-md bg-[var(--color-muted)] object-cover`} />;
}

export const dynamic = "force-dynamic";

function fmtPrice(amount: number | null, currency: string | null, interval: string | null): string {
  if (amount === null) return "";
  const symbol = currency === "USD" ? "$" : currency === "EUR" ? "€" : currency === "GBP" ? "£" : currency ? `${currency} ` : "$";
  const per = interval === "month" ? "/mo" : interval === "year" ? "/yr" : interval === "one_time" ? " one-time" : "";
  return `${symbol}${amount}${per}`;
}

interface ProductCell {
  planId: string;
  planName: string;
  status: string;
  priceMonthly: number | null;
  priceAnnual: number | null;
  currency: string | null;
  interval: string | null;
  isFreePlan: boolean;
  hasFreeTrial: boolean | null;
  features: string[];
  pricingUnavailable: boolean;
  sourceUrl: string | null;
  capturedAt: Date | null;
  thumbKey: string | null;
  availability: string | null;
}

function SoldOut() {
  return <span className="shrink-0 rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground" title="The page declares this product as out of stock. The price shown is the last listed price.">sold out</span>;
}

function PriceDisplay({ p, compact }: { p: ProductCell; compact?: boolean }) {
  const big = compact ? "text-sm font-semibold" : "text-lg font-semibold";
  if (p.isFreePlan) return <span className={big}>Free</span>;
  if (p.pricingUnavailable)
    return <span className="text-sm text-muted-foreground" title="Pricing is behind contact sales, an image, or a marketplace - not readable as text.">Pricing unavailable</span>;
  const main = p.priceMonthly !== null
    ? fmtPrice(p.priceMonthly, p.currency, p.interval === "one_time" ? "one_time" : p.interval === "unknown" ? null : "month")
    : fmtPrice(p.priceAnnual, p.currency, p.interval === "year" ? "year" : p.interval);
  return (
    <span className={big}>
      {main}
      {!compact && p.priceMonthly !== null && p.priceAnnual !== null && (
        <span className="ml-2 text-xs font-normal text-muted-foreground">or {fmtPrice(p.priceAnnual, p.currency, "year")}</span>
      )}
    </span>
  );
}

const CHANGE_STYLE: Record<string, { label: string; cls: string }> = {
  added: { label: "Added", cls: "text-[var(--color-success)]" },
  removed: { label: "Removed", cls: "text-[var(--color-destructive)]" },
  price_up: { label: "Price up", cls: "text-[var(--color-warning)]" },
  price_down: { label: "Price down", cls: "text-[var(--color-success)]" },
  features_changed: { label: "Features", cls: "text-[var(--color-accent)]" },
  sold_out: { label: "Sold out", cls: "text-muted-foreground" },
  back_in_stock: { label: "In stock", cls: "text-[var(--color-success)]" },
  trial_changed: { label: "Trial", cls: "text-[var(--color-accent)]" },
};

const TABS = [
  { key: "catalog", label: "Catalog" },
  { key: "compare", label: "Compare" },
  { key: "changes", label: "Changes" },
] as const;

/** Stores (one-time prices or any photo) get a photo slot on every card; SaaS plan cards stay text-only. */
function storeLike(products: ProductCell[]) {
  return products.some((p) => p.thumbKey || p.interval === "one_time");
}

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ tab?: string; competitor?: string; q?: string; view?: string }> }) {
  const { tab, competitor: competitorFilter, q: rawQ, view: viewParam } = await searchParams;
  const q = (rawQ ?? "").trim().toLowerCase();
  const savedView = (await cookies()).get("rh_catalog_view")?.value;
  const view = (viewParam ?? savedView) === "list" ? "list" : "grid"; // default grid; never switched automatically
  const activeTab = TABS.some((t) => t.key === tab) ? (tab as (typeof TABS)[number]["key"]) : "catalog";
  const session = await requireUser();
  const workspace = await getOrCreateWorkspace(session.user.id, session.user.name);
  const db = getDb();

  const comps = await db.select().from(schema.competitors)
    .where(eq(schema.competitors.workspaceId, workspace.id))
    .orderBy(schema.competitors.name);

  const perCompetitor: { id: string; name: string; demo: boolean; url: string; products: ProductCell[]; pages: { total: number; paused: number; stopped: number; failing: number } }[] = [];
  for (const comp of comps) {
    const plans = await db.select().from(schema.pricingPlans)
      .where(eq(schema.pricingPlans.competitorId, comp.id))
      .orderBy(schema.pricingPlans.name);
    const products: ProductCell[] = [];
    for (const plan of plans) {
      const [latest] = await db.select().from(schema.pricingHistory)
        .where(eq(schema.pricingHistory.planId, plan.id))
        .orderBy(desc(schema.pricingHistory.capturedAt)).limit(1);
      let sourceUrl: string | null = null;
      let capturedAt: Date | null = latest?.capturedAt ?? null;
      if (latest) {
        const [snap] = await db.select({ pageId: schema.snapshots.pageId }).from(schema.snapshots).where(eq(schema.snapshots.id, latest.snapshotId)).limit(1);
        if (snap) {
          const [pg] = await db.select({ url: schema.monitoredPages.url }).from(schema.monitoredPages).where(eq(schema.monitoredPages.id, snap.pageId)).limit(1);
          sourceUrl = pg?.url ?? null;
        }
      }
      products.push({
        planId: plan.id, planName: plan.name, status: plan.isCurrent ? "current" : "removed",
        priceMonthly: latest?.priceMonthly ?? null, priceAnnual: latest?.priceAnnual ?? null,
        currency: latest?.currency ?? null, interval: latest?.interval ?? null,
        isFreePlan: latest?.isFreePlan ?? false, hasFreeTrial: latest?.hasFreeTrial ?? null,
        features: latest?.features ?? [],
        pricingUnavailable: latest ? !(latest.isFreePlan || latest.priceMonthly !== null || latest.priceAnnual !== null) : true,
        sourceUrl, capturedAt, thumbKey: latest?.thumbKey ?? null, availability: latest?.availability ?? null,
      });
    }
    const pageRows = await db.select({ status: schema.monitoredPages.status, lastError: schema.monitoredPages.lastError, note: schema.monitoredPages.note })
      .from(schema.monitoredPages).where(eq(schema.monitoredPages.competitorId, comp.id));
    // paused pages: duplicates we paused ("Duplicate of ..."), demo pages (never crawled, count as pages), or stopped by the user
    const isDemoPage = (r: { note: string | null }) => (r.note ?? "").startsWith("Demo page");
    const dupPaused = pageRows.filter((r) => r.status === "paused" && (r.note ?? "").startsWith("Duplicate of")).length;
    const stopped = pageRows.filter((r) => r.status === "paused" && !isDemoPage(r) && !(r.note ?? "").startsWith("Duplicate of")).length;
    const paused = dupPaused;
    perCompetitor.push({
      id: comp.id, name: comp.name, demo: comp.metadata?.demo === "1", url: comp.url, products,
      pages: { total: pageRows.length - dupPaused - stopped, paused, stopped, failing: pageRows.filter((r) => r.status !== "paused" && (r.status === "error" || r.lastError)).length },
    });
  }
  const visible = competitorFilter ? perCompetitor.filter((c) => c.id === competitorFilter) : perCompetitor;

  // comparison groups: same normalized plan name on 2+ competitors
  const currentCells = visible.flatMap((c) =>
    c.products.filter((p) => p.status === "current").map((p) => ({ ...p, competitorId: c.id, competitorName: c.name }))
  );
  const groups = new Map<string, typeof currentCells>();
  for (const cell of currentCells) {
    const key = normalizePlanName(cell.planName);
    if (!key) continue;
    groups.set(key, [...(groups.get(key) ?? []), cell]);
  }
  const shared = [...groups.values()].filter((g) => new Set(g.map((c) => c.competitorId)).size > 1);
  const sharedComps = [...new Set(currentCells.map((c) => c.competitorName))].sort();

  const changes = await db.select({
    id: schema.productChanges.id,
    changeType: schema.productChanges.changeType,
    summary: schema.productChanges.summary,
    thumbKey: schema.productChanges.thumbKey,
    createdAt: schema.productChanges.createdAt,
    competitorName: schema.competitors.name,
    demo: sql<boolean>`${schema.competitors.metadata}->>'demo' = '1'`,
  }).from(schema.productChanges)
    .innerJoin(schema.competitors, eq(schema.productChanges.competitorId, schema.competitors.id))
    .where(competitorFilter ? and(eq(schema.productChanges.workspaceId, workspace.id), eq(schema.productChanges.competitorId, competitorFilter)) : eq(schema.productChanges.workspaceId, workspace.id))
    .orderBy(desc(schema.productChanges.createdAt))
    .limit(100);

  const anyProducts = visible.some((c) => c.products.length > 0);
  const totalCount = perCompetitor.reduce((n, c) => n + c.products.length, 0);
  const shownCount = visible.reduce((n, c) => n + c.products.filter((p) => !q || p.planName.toLowerCase().includes(q)).length, 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Products &amp; Pricing</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          What your competitors sell and what it costs, extracted from the pages we watch.
        </p>
      </div>

      <nav className="flex gap-1 border-b">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/dashboard/products?tab=${t.key}`}
            className={`-mb-px border-b-2 px-3 py-2 text-sm transition-colors ${
              activeTab === t.key
                ? "border-[var(--color-accent)] font-medium text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {activeTab === "catalog" && (
        <div className="space-y-6">
          <div className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center gap-3 border-b bg-[var(--color-background)]/95 px-1 py-2 backdrop-blur">
            <p className="text-sm" data-testid="catalog-count">
              <span className="font-medium">{shownCount === totalCount ? `${totalCount} product${totalCount === 1 ? "" : "s"}` : `${shownCount} of ${totalCount} products`}</span>
              {shownCount !== totalCount && <span className="text-muted-foreground"> match the filter</span>}
            </p>
            <form action="/dashboard/products" className="ml-auto flex items-center gap-2">
              <input type="hidden" name="tab" value="catalog" />
              {competitorFilter && <input type="hidden" name="competitor" value={competitorFilter} />}
              <input name="q" defaultValue={rawQ ?? ""} placeholder="Filter by name" className="h-7 w-44 rounded-md border bg-transparent px-2 text-sm outline-none focus:border-[var(--color-accent)]" />
            </form>
            {perCompetitor.length > 1 && (
              <div className="flex items-center gap-1 text-xs">
                <Link href={`/dashboard/products?tab=catalog${q ? `&q=${encodeURIComponent(q)}` : ""}`} className={`rounded-full px-2 py-1 ${!competitorFilter ? "bg-[var(--color-muted)] text-foreground" : "text-muted-foreground hover:text-foreground"}`}>All</Link>
                {perCompetitor.map((c) => (
                  <Link key={c.id} href={`/dashboard/products?tab=catalog&competitor=${c.id}${q ? `&q=${encodeURIComponent(q)}` : ""}`} className={`rounded-full px-2 py-1 ${competitorFilter === c.id ? "bg-[var(--color-muted)] text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{c.name}</Link>
                ))}
              </div>
            )}
            <ViewToggle view={view} />
          </div>
          {!anyProducts && (
            <Card className="p-6">
              <p className="text-sm text-muted-foreground">
                No products or prices yet. We read them from the pages we watch: pricing pages for software, product and collection pages for stores. Add a competitor and we pick those pages for you. Prices that only appear in images, behind a login or as "contact us" are not read, and we never guess them.
              </p>
            </Card>
          )}
          {anyProducts && shownCount === 0 && (
            <Card className="p-6"><p className="text-sm text-muted-foreground">No product matches "{rawQ}". Clear the filter to see all {totalCount}.</p></Card>
          )}
          {visible.filter((c) => c.products.length > 0).map((comp) => {
            const list = comp.products.filter((p) => !q || p.planName.toLowerCase().includes(q));
            if (list.length === 0) return null;
            return (
            <section key={comp.id}>
              <div className="mb-3 flex flex-wrap items-baseline gap-x-3">
                <h2 className="text-sm font-medium">
                  <Link href={`/dashboard/competitors/${comp.id}`} className="hover:text-[var(--color-accent)]">{comp.name}</Link><DemoBadge show={comp.demo} />
                </h2>
                <span className="text-xs text-muted-foreground" data-testid="coverage">
                  {comp.products.length} product{comp.products.length === 1 ? "" : "s"} from {comp.pages.total} page{comp.pages.total === 1 ? "" : "s"}
                  {comp.pages.paused > 0 && <> · {comp.pages.paused} duplicate page{comp.pages.paused === 1 ? "" : "s"} paused</>}
                  {comp.pages.stopped > 0 && <> · {comp.pages.stopped} page{comp.pages.stopped === 1 ? "" : "s"} you stopped watching</>}
                  {comp.pages.failing > 0 && <span className="text-[var(--color-warning)]"> · {comp.pages.failing} page{comp.pages.failing === 1 ? "" : "s"} with a problem</span>}
                </span>
              </div>
              {view === "list" ? (
                <Card className="divide-y p-0">
                  {list.map((p) => (
                    <div key={p.planId} className={`flex items-center gap-3 px-3 py-2 text-sm ${p.status === "removed" ? "opacity-60" : ""}`}>
                      <Thumb k={p.thumbKey} size="row" name={p.planName} />
                      <span className="min-w-0 flex-1 truncate font-medium" title={p.planName}>{p.planName}</span>
                      {p.availability === "OutOfStock" && <SoldOut />}
                      {p.status === "removed" && <span className="shrink-0 rounded-full bg-[var(--color-muted)] px-2 py-0.5 text-[11px] text-muted-foreground">removed</span>}
                      <span className="w-36 shrink-0 text-right"><PriceDisplay p={p} compact /></span>
                      <span className="hidden w-56 shrink-0 truncate text-xs text-muted-foreground md:block" title={p.sourceUrl ?? ""}>
                        {p.sourceUrl ? <a href={p.sourceUrl} target="_blank" rel="noreferrer" className="hover:text-[var(--color-accent)]">{new URL(p.sourceUrl).pathname || "/"}</a> : "source unknown"}
                      </span>
                      <span className="hidden w-14 shrink-0 text-right text-xs text-muted-foreground tabular-nums sm:block">{p.capturedAt ? new Date(p.capturedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "-"}</span>
                    </div>
                  ))}
                </Card>
              ) : (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {list.map((p) => (
                  <Card key={p.planId} className={`p-4 ${p.status === "removed" ? "opacity-60" : ""}`}>
                    {(p.thumbKey || storeLike(comp.products)) && <Thumb k={p.thumbKey} size="card" name={p.planName} />}
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <h3 className="font-medium">{p.planName}</h3>
                      <div className="flex items-center gap-2">
                        {p.availability === "OutOfStock" && <SoldOut />}
                        {p.hasFreeTrial && <span className="rounded-full bg-[var(--color-accent-subtle)] px-2 py-0.5 text-[11px] text-[var(--color-accent)]">free trial</span>}
                        {p.status === "removed" && <span className="rounded-full bg-[var(--color-muted)] px-2 py-0.5 text-[11px] text-muted-foreground">removed</span>}
                      </div>
                    </div>
                    <PriceDisplay p={p} />
                    {p.features.length > 0 && (
                      <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
                        {p.features.slice(0, 6).map((f, i) => <li key={i} className="truncate" title={f}>{f}</li>)}
                        {p.features.length > 6 && <li>+{p.features.length - 6} more</li>}
                      </ul>
                    )}
                    <div className="mt-3 border-t pt-2 text-[11px] text-muted-foreground">
                      {p.sourceUrl ? (
                        <>from <a href={p.sourceUrl} target="_blank" rel="noreferrer" className="text-[var(--color-accent)] hover:underline">{new URL(p.sourceUrl).pathname || "/"}</a></>
                      ) : "source page unknown"}
                      {p.capturedAt && <> · captured {new Date(p.capturedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</>}
                    </div>
                  </Card>
                ))}
              </div>
              )}
            </section>
            );
          })}
        </div>
      )}

      {activeTab === "compare" && (
        <div className="space-y-6">
          {currentCells.length === 0 ? (
            <Card className="p-6">
              <p className="text-sm text-muted-foreground">Nothing to compare yet. Products with prices from all your competitors line up here side by side once they are found.</p>
            </Card>
          ) : (
            <>
              {shared.length > 0 && (
                <section>
                  <h2 className="mb-3 text-sm font-medium">Same plan names across competitors</h2>
                  <Card className="overflow-x-auto p-0">
                    <table className="w-full min-w-[560px] text-sm">
                      <thead>
                        <tr className="border-b text-left text-xs text-muted-foreground">
                          <th className="px-4 py-3 font-medium">Plan</th>
                          {sharedComps.map((name) => <th key={name} className="px-4 py-3 font-medium">{name}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {shared.map((group) => (
                          <tr key={normalizePlanName(group[0].planName)} className="border-b last:border-0">
                            <td className="px-4 py-3 font-medium">{group[0].planName}</td>
                            {sharedComps.map((compName) => {
                              const cell = group.find((c) => c.competitorName === compName);
                              if (!cell) return <td key={compName} className="px-4 py-3 text-muted-foreground">-</td>;
                              return <td key={compName} className="px-4 py-3">{cell.isFreePlan ? "Free" : cell.pricingUnavailable ? <span className="text-muted-foreground">unavailable</span> : <PriceDisplay p={cell} />}{cell.availability === "OutOfStock" && <> <SoldOut /></>}</td>;
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </Card>
                </section>
              )}
              <section>
                <h2 className="mb-3 text-sm font-medium">All current plans</h2>
                <Card className="overflow-x-auto p-0">
                  <table className="w-full min-w-[640px] text-sm">
                    <thead>
                      <tr className="border-b text-left text-xs text-muted-foreground">
                        <th className="px-4 py-3 font-medium">Competitor</th>
                        <th className="px-4 py-3 font-medium">Plan</th>
                        <th className="px-4 py-3 font-medium">Price</th>
                        <th className="px-4 py-3 font-medium">Trial</th>
                        <th className="px-4 py-3 font-medium">Features</th>
                        <th className="px-4 py-3 font-medium">Captured</th>
                      </tr>
                    </thead>
                    <tbody>
                      {currentCells.map((cell) => (
                        <tr key={`${cell.competitorId}:${cell.planId}`} className="border-b last:border-0">
                          <td className="px-4 py-3">{cell.competitorName}</td>
                          <td className="px-4 py-3 font-medium"><span className="flex items-center gap-2">{cell.thumbKey && <Thumb k={cell.thumbKey} size="row" name={cell.planName} />}<span>{cell.planName}</span>{cell.availability === "OutOfStock" && <SoldOut />}</span></td>
                          <td className="px-4 py-3">{cell.isFreePlan ? "Free" : cell.pricingUnavailable ? <span className="text-muted-foreground">unavailable</span> : <PriceDisplay p={cell} />}</td>
                          <td className="px-4 py-3 text-muted-foreground">{cell.hasFreeTrial ? "free trial" : "-"}</td>
                          <td className="px-4 py-3 text-muted-foreground">{cell.features.length > 0 ? `${cell.features.length} listed` : "-"}</td>
                          <td className="px-4 py-3 text-muted-foreground">{cell.capturedAt ? new Date(cell.capturedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Card>
              </section>
            </>
          )}
        </div>
      )}

      {activeTab === "changes" && (
        <div>
          {changes.length === 0 ? (
            <Card className="p-6">
              <p className="text-sm text-muted-foreground">No product changes yet. We record a change when a later capture shows a product added or removed, or a price that moved. If the pages have not changed since the first capture, nothing appears here.</p>
            </Card>
          ) : (
            <Card className="divide-y p-0">
              {changes.map((c) => {
                const style = CHANGE_STYLE[c.changeType] ?? { label: c.changeType, cls: "text-muted-foreground" };
                return (
                  <div key={c.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                    {c.thumbKey && <Thumb k={c.thumbKey} size="row" name={c.summary} />}
                    <span className={`w-20 shrink-0 text-xs font-medium ${style.cls}`}>{style.label}</span>
                    <span className="flex-1 truncate" title={c.summary}>{c.summary}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{c.competitorName}<DemoBadge show={c.demo} /></span>
                    <span className="shrink-0 text-xs text-muted-foreground">{new Date(c.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                  </div>
                );
              })}
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
