import { asc, eq, isNull, and } from "drizzle-orm";
import { requireUser } from "@/lib/session";
import { getOrCreateWorkspace } from "@/lib/workspace";
import { getDb, schema } from "@/db/client";
import { TimeMachine } from "@/components/time-machine";

export const dynamic = "force-dynamic";

export default async function TimeMachinePage() {
  const session = await requireUser();
  const workspace = await getOrCreateWorkspace(session.user.id, session.user.name);
  const db = getDb();
  const competitors = await db
    .select({ id: schema.competitors.id, name: schema.competitors.name })
    .from(schema.competitors)
    .where(and(eq(schema.competitors.workspaceId, workspace.id), isNull(schema.competitors.archivedAt)))
    .orderBy(asc(schema.competitors.name));
  const pages = await db
    .select({ id: schema.monitoredPages.id, competitorId: schema.monitoredPages.competitorId, url: schema.monitoredPages.url })
    .from(schema.monitoredPages)
    .where(eq(schema.monitoredPages.workspaceId, workspace.id))
    .orderBy(asc(schema.monitoredPages.url));

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">Time Machine</h1>
        <p className="text-sm text-[var(--color-muted-foreground)]">
          Travel through captured versions of any monitored page. Dates are capture dates.
        </p>
      </div>
      <TimeMachine competitors={competitors} pages={pages} />
    </div>
  );
}
