import Link from "next/link";
import { DemoBadge } from "@/components/demo-badge";
import { desc, eq, inArray, sql } from "drizzle-orm";
import { requireUser } from "@/lib/session";
import { getOrCreateWorkspace } from "@/lib/workspace";
import { getDb, schema } from "@/db/client";
import { aiConfigured } from "@/lib/env";
import { Card } from "@/components/ui/card";
import { AnalyzeButton } from "./analyze-button";

export const dynamic = "force-dynamic";

interface Interpretation {
  what_changed?: string;
  why_it_matters?: string;
  implications?: string[];
}

export default async function ActivityPage() {
  const session = await requireUser();
  const workspace = await getOrCreateWorkspace(session.user.id, session.user.name);
  const db = getDb();
  const changes = await db
    .select({
      id: schema.detectedChanges.id,
      summary: schema.detectedChanges.summary,
      category: schema.detectedChanges.category,
      changeType: schema.detectedChanges.changeType,
      importance: schema.detectedChanges.importanceScore,
      confidence: schema.detectedChanges.confidenceScore,
      detectedAt: schema.detectedChanges.detectedAt,
      pageUrl: schema.monitoredPages.url,
      pageId: schema.monitoredPages.id,
      competitorName: schema.competitors.name,
      competitorId: schema.competitors.id,
      demo: sql<boolean>`${schema.competitors.metadata}->>'demo' = '1'`,
    })
    .from(schema.detectedChanges)
    .innerJoin(schema.monitoredPages, eq(schema.detectedChanges.pageId, schema.monitoredPages.id))
    .innerJoin(schema.competitors, eq(schema.monitoredPages.competitorId, schema.competitors.id))
    .where(eq(schema.detectedChanges.workspaceId, workspace.id))
    .orderBy(desc(schema.detectedChanges.detectedAt))
    .limit(100);

  const insights = changes.length
    ? await db
        .select()
        .from(schema.aiInsights)
        .where(inArray(schema.aiInsights.changeId, changes.map((c) => c.id)))
    : [];
  const insightByChange = new Map(insights.map((i) => [i.changeId, i]));
  const aiOn = aiConfigured();

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">Activity</h1>
        <p className="text-sm text-[var(--color-muted-foreground)]">Every meaningful change, newest first.</p>
      </div>
      {changes.length === 0 ? (
        <Card className="p-8 text-center text-sm text-[var(--color-muted-foreground)]">
          No changes detected yet. Once monitored pages change, each one lands here with its evidence.
        </Card>
      ) : (
        <div className="flex flex-col gap-2">
          {changes.map((c) => {
            const insight = insightByChange.get(c.id);
            const interp = (insight?.interpretation || {}) as Interpretation;
            return (
              <Card key={c.id} className="p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-muted-foreground)]">
                  <Link href={`/dashboard/competitors/${c.competitorId}`} className="font-medium text-foreground hover:underline">{c.competitorName}</Link><DemoBadge show={c.demo} />
                  <span className="capitalize">{c.category.replace("_", " ")}</span>
                  <span>importance {Math.round(c.importance)}</span>
                  <span className="ml-auto tabular-nums">{new Date(c.detectedAt).toLocaleString()}</span>
                </div>
                <p className="mt-1">{c.summary}</p>
                <p className="mt-0.5 truncate text-xs text-[var(--color-muted-foreground)]">{c.pageUrl}</p>

                {insight ? (
                  <div className="mt-2 rounded-md border border-[var(--color-border)] bg-[var(--color-muted)]/40 p-2.5">
                    <div className="flex items-center gap-2 text-xs font-medium">
                      <span>AI insight</span>
                      <span className="text-[var(--color-muted-foreground)]">{insight.provider}/{insight.model}</span>
                    </div>
                    <p className="mt-1 text-sm">{insight.summary}</p>
                    {interp.what_changed && <p className="mt-1 text-sm">{interp.what_changed}</p>}
                    {insight.observedFacts.length > 0 && (
                      <div className="mt-2">
                        <p className="text-xs font-medium text-[var(--color-muted-foreground)]">Observed facts</p>
                        <ul className="mt-0.5 list-disc pl-4 text-xs">
                          {insight.observedFacts.map((f, i) => <li key={i}>{f}</li>)}
                        </ul>
                      </div>
                    )}
                    {(interp.why_it_matters || (interp.implications?.length ?? 0) > 0) && (
                      <div className="mt-2">
                        <p className="text-xs font-medium text-[var(--color-muted-foreground)]">Interpretation (AI-generated, not confirmed fact)</p>
                        {interp.why_it_matters && <p className="mt-0.5 text-xs">{interp.why_it_matters}</p>}
                        {interp.implications && interp.implications.length > 0 && (
                          <ul className="mt-0.5 list-disc pl-4 text-xs">
                            {interp.implications.map((f, i) => <li key={i}>{f}</li>)}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                ) : aiOn ? (
                  <div className="mt-2"><AnalyzeButton changeId={c.id} /></div>
                ) : (
                  <p className="mt-2 text-xs text-[var(--color-muted-foreground)]">
                    AI insights are off. Set AI_PROVIDER (for example groq) and AI_API_KEY to enable them.
                  </p>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
