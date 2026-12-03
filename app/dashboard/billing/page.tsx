import { eq } from "drizzle-orm";
import { requireUser } from "@/lib/session";
import { getOrCreateWorkspace } from "@/lib/workspace";
import { getDb, schema } from "@/db/client";
import { getPlans } from "@/lib/plans";
import { storageSummary, formatBytes } from "@/lib/retention";
import { RetentionSelect } from "./retention-select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function BillingPage() {
  const session = await requireUser();
  const workspace = await getOrCreateWorkspace(session.user.id, session.user.name);
  const db = getDb();
  const [sub] = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.workspaceId, workspace.id)).limit(1);
  const plans = await getPlans();
  const current = plans.find((p) => p.id === (sub?.planId ?? "free")) ?? plans[0];

  const retentionDays = (await db.select({ d: schema.workspaces.imageRetentionDays }).from(schema.workspaces).where(eq(schema.workspaces.id, workspace.id)).limit(1))[0]?.d ?? null;
  const storage = await storageSummary(workspace.id, retentionDays);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">Billing & usage</h1>
        <p className="text-sm text-[var(--color-muted-foreground)]">
          Payment provider not connected yet - plans and limits are live, charging is not.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Current plan: {current.name}</CardTitle>
          <CardDescription>
            {current.priceMonthlyUsd === 0 ? "No charge" : `$${current.priceMonthlyUsd}/month`} · up to {current.maxCompetitors} competitors, {current.maxPages} pages
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-4">
            {plans.map((p) => (
              <div key={p.id} className={`rounded-lg border p-4 ${p.id === (sub?.planId ?? "free") ? "border-[var(--color-accent)]" : ""}`}>
                <p className="text-sm font-medium">{p.name}</p>
                <p className="mt-1 text-xl font-semibold tabular-nums">${p.priceMonthlyUsd}<span className="text-xs font-normal text-[var(--color-muted-foreground)]">/mo</span></p>
                <p className="mt-1 text-xs text-[var(--color-muted-foreground)]">{p.maxCompetitors} competitors · {p.maxPages} pages</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs text-[var(--color-muted-foreground)]">
            Checkout, upgrades and the billing portal arrive once a payment provider compatible with the
            business&apos;s country is configured (Phase 2). No card is stored anywhere.
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Storage used: {formatBytes(storage.totalBytes)}</CardTitle>
          <CardDescription>
            {storage.versions} stored version{storage.versions === 1 ? "" : "s"} across your watched pages. Screenshots are saved only when a page actually changed, never on a check that found nothing new.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid gap-3 text-sm sm:grid-cols-3" data-testid="storage-breakdown">
            <div><dt className="text-xs text-[var(--color-muted-foreground)]">Screenshots ({storage.screenshots})</dt><dd className="font-medium tabular-nums">{formatBytes(storage.screenshotBytes)}</dd></div>
            <div><dt className="text-xs text-[var(--color-muted-foreground)]">Saved page copies</dt><dd className="font-medium tabular-nums">{formatBytes(storage.rawPageBytes)}</dd></div>
            <div><dt className="text-xs text-[var(--color-muted-foreground)]">Product thumbnails ({storage.thumbnails})</dt><dd className="font-medium tabular-nums">{formatBytes(storage.thumbnailBytes)}</dd></div>
          </dl>
          <div className="flex flex-wrap items-center gap-3 border-t pt-4 text-sm">
            <span>Keep every screenshot for</span>
            <RetentionSelect days={retentionDays} />
            <span className="text-xs text-[var(--color-muted-foreground)]">
              {retentionDays === null
                ? "Nothing is ever removed."
                : `Then keep the newest version of each month, per page. ${storage.removable.screenshots > 0 ? `Next daily clean-up removes ${storage.removable.screenshots} screenshot${storage.removable.screenshots === 1 ? "" : "s"} (${formatBytes(storage.removable.bytes)}).` : "Nothing is old enough to remove yet."}`}
            </span>
          </div>
          <p className="text-xs text-[var(--color-muted-foreground)]">
            Only screenshots are ever removed. Prices, text, detected changes, saved page copies and product thumbnails are kept.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
