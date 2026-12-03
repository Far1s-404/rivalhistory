import Link from "next/link";
import { DemoBadge, demoSql } from "@/components/demo-badge";
import { DemoLoadButton } from "@/components/demo-controls";
import { and, desc, eq, isNull } from "drizzle-orm";
import { requireUser } from "@/lib/session";
import { getOrCreateWorkspace } from "@/lib/workspace";
import { getDb, schema } from "@/db/client";
import { Card } from "@/components/ui/card";
import { Plus } from "lucide-react";

export const dynamic = "force-dynamic";

const importanceColor: Record<string, string> = {
  low: "text-[var(--color-muted-foreground)]",
  medium: "text-[var(--color-foreground)]",
  high: "text-[var(--color-warning)]",
  critical: "text-[var(--color-destructive)]",
};

export default async function CompetitorsPage() {
  const session = await requireUser();
  const workspace = await getOrCreateWorkspace(session.user.id, session.user.name);
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.competitors)
    .where(and(eq(schema.competitors.workspaceId, workspace.id), isNull(schema.competitors.archivedAt)))
    .orderBy(desc(schema.competitors.createdAt));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Competitors</h1>
          <p className="text-sm text-[var(--color-muted-foreground)]">{rows.length} tracked</p>
        </div>
        <Link
          href="/dashboard/competitors/new"
          className="flex h-8 items-center gap-1.5 rounded-md bg-[var(--color-accent)] px-3 text-xs font-medium text-[var(--color-accent-foreground)] hover:opacity-90"
        >
          <Plus size={14} /> Add competitor
        </Link>
      </div>

      {rows.length === 0 ? (
        <Card className="flex flex-col items-center gap-2 p-10 text-center">
          <p className="text-sm font-medium">No competitors yet</p>
          <p className="max-w-sm text-sm text-[var(--color-muted-foreground)]">
            Add a competitor&apos;s website and RivalHistory will start recording its public pages.
          </p>
          <p className="max-w-sm text-xs text-[var(--color-muted-foreground)]">Or look around first: demo data adds three fictional competitors with about 8 weeks of history, clearly marked Demo, removable in one click.</p>
          <DemoLoadButton />
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((c) => (
            <Link key={c.id} href={`/dashboard/competitors/${c.id}`}>
              <Card className="flex h-full flex-col gap-3 p-4 transition-colors hover:bg-[var(--color-muted)]">
                <div className="flex items-center gap-3">
                  {c.faviconUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.faviconUrl} alt="" className="h-8 w-8 rounded-md border object-contain" />
                  ) : (
                    <span className="flex h-8 w-8 items-center justify-center rounded-md border text-sm font-medium">
                      {c.name.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{c.name}<DemoBadge show={demoSql(c.metadata)} /></p>
                    <p className="truncate text-xs text-[var(--color-muted-foreground)]">{c.domain}</p>
                  </div>
                </div>
                {c.description && (
                  <p className="line-clamp-2 text-xs text-[var(--color-muted-foreground)]">{c.description}</p>
                )}
                <p className={`mt-auto text-xs capitalize ${importanceColor[c.importance]}`}>{c.importance} importance</p>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
