import { and, desc, eq } from "drizzle-orm";
import { requireUser } from "@/lib/session";
import { getOrCreateWorkspace } from "@/lib/workspace";
import { getDb, schema } from "@/db/client";
import { Card } from "@/components/ui/card";
import { MarkAllRead } from "./mark-read";
import { NotificationPrefs } from "./prefs";
import { PreviewSummary } from "./preview-summary";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const session = await requireUser();
  const workspace = await getOrCreateWorkspace(session.user.id, session.user.name);
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.notifications)
    .where(and(eq(schema.notifications.workspaceId, workspace.id), eq(schema.notifications.userId, session.user.id)))
    .orderBy(desc(schema.notifications.createdAt))
    .limit(100);
  const unread = rows.filter((r) => !r.readAt).length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Notifications</h1>
          <p className="text-sm text-[var(--color-muted-foreground)]">{unread} unread</p>
        </div>
        <div className="flex gap-2"><PreviewSummary />{unread > 0 && <MarkAllRead />}</div>
      </div>
      <NotificationPrefs />
      {rows.length === 0 ? (
        <Card className="p-8 text-center text-sm text-[var(--color-muted-foreground)]">
          Nothing yet. Notifications appear when monitored pages change. A weekly summary also arrives here every 7 days, on by default, even when nothing changed.
        </Card>
      ) : (
        <div className="flex flex-col gap-2">
          {rows.map((n) => (
            <Card key={n.id} className={`p-3 text-sm ${n.readAt ? "opacity-60" : ""}`}>
              <div className="flex items-center justify-between gap-2">
                <p className="font-medium">{n.title}{n.dedupKey?.startsWith("heartbeat-") || n.dedupKey?.startsWith("summary-now-") ? <span className="ml-2 rounded-full bg-[var(--color-accent-subtle)] px-2 py-0.5 text-[11px] font-normal text-[var(--color-accent)]">weekly summary</span> : null}</p>
                <span className="text-xs text-[var(--color-muted-foreground)] tabular-nums">{new Date(n.createdAt).toLocaleString()}</span>
              </div>
              <p className="whitespace-pre-line text-[var(--color-muted-foreground)]">{n.body}</p>
            </Card>
          ))}
        </div>
      )}
      <p className="text-xs text-[var(--color-muted-foreground)]">
        Coming later: Slack notifications and configurable webhooks.
      </p>
    </div>
  );
}
