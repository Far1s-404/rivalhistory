import { requireUser } from "@/lib/session";
import { getOrCreateWorkspace } from "@/lib/workspace";
import { demoStatus } from "@/lib/demo/load";
import { DemoLoadButton, DemoClearButton } from "@/components/demo-controls";
import { getDb, schema } from "@/db/client";
import { env } from "@/lib/env";
import { count, eq } from "drizzle-orm";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await requireUser();
  const workspace = await getOrCreateWorkspace(session.user.id, session.user.name);
  const demo = await demoStatus(workspace.id);
  const [nc] = await getDb().select({ n: count() }).from(schema.competitors).where(eq(schema.competitors.workspaceId, workspace.id));
  const [np] = await getDb().select({ n: count() }).from(schema.monitoredPages).where(eq(schema.monitoredPages.workspaceId, workspace.id));
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-lg font-semibold tracking-tight">Workspace settings</h1>
      <Card>
        <CardHeader><CardTitle>Workspace</CardTitle><CardDescription>Basic workspace information.</CardDescription></CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          <p><span className="text-[var(--color-muted-foreground)]">Name:</span> {workspace.name}</p>
          <p><span className="text-[var(--color-muted-foreground)]">Slug:</span> {workspace.slug}</p>
          <p><span className="text-[var(--color-muted-foreground)]">Your account:</span> {session.user.name} ({session.user.email})</p>
          <p className="text-xs text-[var(--color-muted-foreground)]">Workspace id {workspace.id} · {nc.n} competitors (including archived) · {np.n} pages · data folder {env.databaseUrl ? "managed database" : env.dataDir}</p>
          <p className="text-xs text-[var(--color-muted-foreground)]">Renaming, company info and danger-zone actions are being built.</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Demo data</CardTitle>
          <CardDescription>Three fictional competitors with about 8 weeks of history, so you can see reports, Market Radar and Time Machine filled in. Every demo item is marked Demo. Clearing removes only demo data. Your real competitors, pages and history are never touched, and reports are always kept.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3 text-sm">
          {demo.loaded ? (<><span className="text-xs text-[var(--color-muted-foreground)]">Loaded ({demo.competitors} demo competitors).</span><DemoClearButton tone="plain" /></>) : (<DemoLoadButton />)}
        </CardContent>
      </Card>
    </div>
  );
}
