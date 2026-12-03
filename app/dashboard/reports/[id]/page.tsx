import Link from "next/link";
import { DemoBadge } from "@/components/demo-badge";
import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { getOrCreateWorkspace } from "@/lib/workspace";
import { getDb, schema } from "@/db/client";
import { Card } from "@/components/ui/card";
import type { ReportContent } from "@/lib/reports/generate";
import { ExportButtons } from "./export-buttons";

export const dynamic = "force-dynamic";

export default async function ReportDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireUser();
  const workspace = await getOrCreateWorkspace(session.user.id, session.user.name);
  const { id } = await params;
  const db = getDb();
  const [report] = await db
    .select()
    .from(schema.reports)
    .where(and(eq(schema.reports.id, id), eq(schema.reports.workspaceId, workspace.id)))
    .limit(1);
  if (!report) notFound();
  const content = report.content as unknown as ReportContent;
  // a report is stored text: it never depends on competitor rows. If some were removed since (demo data cleared), say so.
  const live = new Set((await db.select({ id: schema.competitors.id }).from(schema.competitors).where(eq(schema.competitors.workspaceId, workspace.id))).map((c) => c.id));
  const removed = (content.sections ?? []).filter((s) => !live.has(s.competitorId));

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Link href="/dashboard/reports" className="text-xs text-[var(--color-muted-foreground)] hover:text-foreground">&larr; All reports</Link>
        <h1 className="mt-1 text-lg font-semibold tracking-tight">{report.title}</h1>
        <div className="mt-1"><ExportButtons reportId={report.id} /></div>
        <p className="text-sm text-[var(--color-muted-foreground)]">
          {[
            `${content.totals.competitors} ${content.totals.competitors === 1 ? "competitor" : "competitors"}`,
            `${content.totals.monitoredPages} ${content.totals.monitoredPages === 1 ? "page" : "pages"}`,
            `${content.totals.changes} ${content.totals.changes === 1 ? "change" : "changes"}`,
            `${content.totals.pricingMovements} ${content.totals.pricingMovements === 1 ? "pricing movement" : "pricing movements"}`,
          ].join(", ")}.
        </p>
      </div>

      {removed.length > 0 && (
        <Card className="p-3 text-xs text-[var(--color-muted-foreground)]">
          {removed.length === 1 ? "One competitor in this report has" : `${removed.length} competitors in this report have`} since been removed ({removed.map((r) => r.competitorName).join(", ")}). The report below is the saved copy and is unchanged.
        </Card>
      )}

      {content.includesDemo && (
        <Card className="border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          <span className="font-medium uppercase tracking-wide text-amber-400">Demo</span>{" "}
          This report includes fictional demo competitors. Clearing demo data never deletes a report; it stays as a saved copy.
        </Card>
      )}

      {content.aiSummary ? (
        <Card className="p-4">
          <p className="text-xs font-medium text-[var(--color-muted-foreground)]">
            Executive summary (AI-generated from the facts below{content.generatedWith.provider ? `, ${content.generatedWith.provider}/${content.generatedWith.model}` : ""})
          </p>
          <p className="mt-1.5 text-sm">{content.aiSummary.replace(/\s?\[(CO|PG|CH|PL):\d+\]/g, "")}</p>
        </Card>
      ) : (
        <Card className="p-4 text-sm text-[var(--color-muted-foreground)]">
          AI summary off. Set AI_PROVIDER and AI_API_KEY to add an executive summary; the facts below are complete either way.
        </Card>
      )}

      {content.sections.length === 0 ? (
        <Card className="p-8 text-center text-sm text-[var(--color-muted-foreground)]">
          No changes or pricing movements were captured in this period. That is the honest answer, not a missing report.
        </Card>
      ) : (
        content.sections.map((s) => (
          <Card key={s.competitorId} className="p-4">
            <h2 className="text-sm font-semibold">{s.competitorName}<DemoBadge show={!!s.demo} /></h2>
            {s.changes.length > 0 && (
              <div className="mt-2">
                <p className="text-xs font-medium text-[var(--color-muted-foreground)]">Changes ({s.changes.length})</p>
                <ul className="mt-1 flex flex-col gap-1.5">
                  {s.changes.map((ch) => (
                    <li key={ch.id} className="text-sm">
                      <span className="text-xs text-[var(--color-muted-foreground)]">
                        [{ch.category} | importance {ch.importance} | {ch.detectedAt.slice(0, 10)}]
                      </span>{" "}
                      {ch.summary}
                      <span className="block truncate text-xs text-[var(--color-muted-foreground)]">{ch.pageUrl}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {s.pricingMovements.length > 0 && (
              <div className="mt-2">
                <p className="text-xs font-medium text-[var(--color-muted-foreground)]">Pricing movements ({s.pricingMovements.length})</p>
                <ul className="mt-1 flex flex-col gap-1">
                  {s.pricingMovements.map((p, i) => (
                    <li key={i} className="text-sm">
                      {p.planName}: {p.previousPrice != null ? `${p.previousPrice} → ` : "initial capture "}{p.newPrice ?? "?"} {p.currency || ""}
                      <span className="ml-1 text-xs text-[var(--color-muted-foreground)]"> ({p.capturedAt.slice(0, 10)})</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
        ))
      )}
    </div>
  );
}
