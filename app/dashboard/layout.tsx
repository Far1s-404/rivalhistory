import { requireUser } from "@/lib/session";
import { getOrCreateWorkspace } from "@/lib/workspace";
import { AppShell } from "@/components/app-shell";
import { isAdminEmail } from "@/lib/admin";
import { demoStatus } from "@/lib/demo/load";
import { DemoBanner } from "@/components/demo-controls";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await requireUser();
  const workspace = await getOrCreateWorkspace(session.user.id, session.user.name);
  const demo = await demoStatus(workspace.id);
  return (
    <AppShell user={session.user} workspaceName={workspace.name} isAdmin={isAdminEmail(session.user.email)}>
      {demo.loaded && <DemoBanner competitors={demo.competitors} />}
      {children}
    </AppShell>
  );
}
