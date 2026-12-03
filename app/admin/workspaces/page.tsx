import Link from "next/link";
import { count, desc, eq } from "drizzle-orm";
import { requireAdmin } from "@/lib/admin";
import { getDb, schema } from "@/db/client";
import { Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function AdminWorkspacesPage() {
  await requireAdmin();
  const db = getDb();
  const workspaces = await db.select().from(schema.workspaces).orderBy(desc(schema.workspaces.createdAt)).limit(200);
  const rows = await Promise.all(workspaces.map(async (w) => {
    const [comps] = await db.select({ n: count() }).from(schema.competitors).where(eq(schema.competitors.workspaceId, w.id));
    const [pages] = await db.select({ n: count() }).from(schema.monitoredPages).where(eq(schema.monitoredPages.workspaceId, w.id));
    const [snaps] = await db.select({ n: count() }).from(schema.snapshots).where(eq(schema.snapshots.workspaceId, w.id));
    const [members] = await db.select({ n: count() }).from(schema.workspaceMembers).where(eq(schema.workspaceMembers.workspaceId, w.id));
    const [sub] = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.workspaceId, w.id)).limit(1);
    return { w, comps: comps.n, pages: pages.n, snaps: snaps.n, members: members.n, plan: sub?.planId ?? "free" };
  }));

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Workspaces</h1>
        <Link href="/admin" className="text-sm text-[var(--color-accent)] hover:underline">Back to admin</Link>
      </div>
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="px-4 py-3 font-medium">Workspace</th>
              <th className="px-4 py-3 font-medium">Plan</th>
              <th className="px-4 py-3 font-medium">Members</th>
              <th className="px-4 py-3 font-medium">Competitors</th>
              <th className="px-4 py-3 font-medium">Pages</th>
              <th className="px-4 py-3 font-medium">Versions</th>
              <th className="px-4 py-3 font-medium">Created</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ w, comps, pages, snaps, members, plan }) => (
              <tr key={w.id} className="border-b last:border-0">
                <td className="px-4 py-3 font-medium">{w.name}</td>
                <td className="px-4 py-3">{plan}</td>
                <td className="px-4 py-3 tabular-nums">{members}</td>
                <td className="px-4 py-3 tabular-nums">{comps}</td>
                <td className="px-4 py-3 tabular-nums">{pages}</td>
                <td className="px-4 py-3 tabular-nums">{snaps}</td>
                <td className="px-4 py-3 text-muted-foreground">{new Date(w.createdAt).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </main>
  );
}
