import { requireUser } from "@/lib/session";
import { getOrCreateWorkspace } from "@/lib/workspace";
import { FirstRun } from "@/components/first-run";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const session = await requireUser();
  await getOrCreateWorkspace(session.user.id, session.user.name);
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-6 p-6">
      <span className="text-center text-sm font-semibold tracking-tight">RivalHistory</span>
      <div className="text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Watch your first competitor</h1>
        <p className="mt-2 text-sm text-[var(--color-muted-foreground)]">
          Paste their website. We find their pricing and product pages and start watching, no setup needed.
        </p>
      </div>
      <FirstRun />
    </main>
  );
}
