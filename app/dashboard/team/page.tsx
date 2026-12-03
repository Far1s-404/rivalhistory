import { requireUser } from "@/lib/session";
import { getOrCreateWorkspace } from "@/lib/workspace";
import { getDb, schema } from "@/db/client";
import { and, eq } from "drizzle-orm";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TeamManager } from "./team-manager";

export const dynamic = "force-dynamic";

export default async function TeamPage() {
  const session = await requireUser();
  const workspace = await getOrCreateWorkspace(session.user.id, session.user.name);
  const db = getDb();
  const members = await db
    .select({ userId: schema.workspaceMembers.userId, role: schema.workspaceMembers.role, name: schema.users.name, email: schema.users.email })
    .from(schema.workspaceMembers)
    .innerJoin(schema.users, eq(schema.workspaceMembers.userId, schema.users.id))
    .where(eq(schema.workspaceMembers.workspaceId, workspace.id));
  const invitations = await db.select().from(schema.workspaceInvitations)
    .where(and(eq(schema.workspaceInvitations.workspaceId, workspace.id), eq(schema.workspaceInvitations.status, "pending")));
  const me = members.find((m) => m.userId === session.user.id);
  const canManage = me?.role === "owner" || me?.role === "admin";

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">Team</h1>
        <p className="text-sm text-[var(--color-muted-foreground)]">
          {members.length} member{members.length === 1 ? "" : "s"} in {workspace.name}. Roles: owner, admin, member, viewer.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Members</CardTitle>
          <CardDescription>Owners and admins can change roles, remove members and invite people.</CardDescription>
        </CardHeader>
        <CardContent>
          <TeamManager
            members={members.map((m) => ({ ...m, isYou: m.userId === session.user.id }))}
            invitations={invitations.map((i) => ({ id: i.id, email: i.email, role: i.role, expiresAt: i.expiresAt.toISOString() }))}
            canManage={canManage}
          />
        </CardContent>
      </Card>
    </div>
  );
}
