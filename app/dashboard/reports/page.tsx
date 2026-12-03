import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { requireUser } from "@/lib/session";
import { getOrCreateWorkspace } from "@/lib/workspace";
import { getDb, schema } from "@/db/client";
import { Card } from "@/components/ui/card";
import { GenerateButton } from "./generate-button";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const session = await requireUser();
  const workspace = await getOrCreateWorkspace(session.user.id, session.user.name);
  const db = getDb();
  const reports = await db
    .select()
    .from(schema.reports)
    .where(eq(schema.reports.workspaceId, workspace.id))
    .orderBy(desc(schema.reports.createdAt))
    .limit(50);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h1 className="text-lg font-semibold tracking-tight">Reports</h1>
          <p className="text-sm text-[var(--color-muted-foreground)]">
            Competitive intelligence reports built from your captured data.
          </p>
        </div>
        <GenerateButton />
      </div>
      {reports.length === 0 ? (
        <Card className="p-8 text-center text-sm text-[var(--color-muted-foreground)]">
          No reports yet. Generate one to get an evidence-backed summary of what your competitors changed.
        </Card>
      ) : (
        <div className="flex flex-col gap-2">
          {reports.map((r) => {
            const content = r.content as { totals?: { changes?: number; pricingMovements?: number }; generatedWith?: { ai?: boolean } };
            return (
              <Link key={r.id} href={`/dashboard/reports/${r.id}`}>
                <Card className="p-3 text-sm transition hover:border-[var(--color-accent)]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{r.title}</span>
                    <span className="rounded-full bg-[var(--color-muted)] px-2 py-0.5 text-xs text-[var(--color-muted-foreground)]">{r.kind.replace("_", " ")}</span>
                    {content.generatedWith?.ai && (
                      <span className="rounded-full bg-[var(--color-muted)] px-2 py-0.5 text-xs text-[var(--color-muted-foreground)]">AI summary</span>
                    )}
                    <span className="ml-auto text-xs text-[var(--color-muted-foreground)] tabular-nums">
                      {new Date(r.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--color-muted-foreground)]">
                    {content.totals?.changes ?? 0} changes, {content.totals?.pricingMovements ?? 0} pricing movements
                  </p>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
