import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { requireAdmin } from "@/lib/admin";
import { getDb, schema } from "@/db/client";
import { Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  await requireAdmin();
  const db = getDb();
  const users = await db.select().from(schema.users).orderBy(desc(schema.users.createdAt)).limit(200);
  const members = await db.select().from(schema.workspaceMembers);
  const workspaces = await db.select().from(schema.workspaces);
  const wsName = new Map(workspaces.map((w) => [w.id, w.name]));
  const byUser = new Map<string, { name: string; role: string }[]>();
  for (const m of members) {
    const arr = byUser.get(m.userId) ?? [];
    arr.push({ name: wsName.get(m.workspaceId) ?? "?", role: m.role });
    byUser.set(m.userId, arr);
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Users</h1>
        <Link href="/admin" className="text-sm text-[var(--color-accent)] hover:underline">Back to admin</Link>
      </div>
      <Card className="divide-y p-0">
        {users.map((u) => (
          <div key={u.id} className="flex items-center gap-4 px-4 py-3 text-sm">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{u.name}</p>
              <p className="truncate text-xs text-muted-foreground">{u.email}</p>
            </div>
            <div className="text-xs text-muted-foreground">
              {(byUser.get(u.id) ?? []).map((m) => `${m.name} (${m.role})`).join(", ") || "no workspace"}
            </div>
            <span className="shrink-0 text-xs text-muted-foreground">{new Date(u.createdAt).toLocaleDateString()}</span>
          </div>
        ))}
        {users.length === 0 && <p className="px-4 py-6 text-sm text-muted-foreground">No users yet.</p>}
      </Card>
    </main>
  );
}
