import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { AcceptInvite } from "./accept";

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const session = await getSession();
  if (!session) redirect(`/register?next=/invite/${token}`);
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <AcceptInvite token={token} />
    </main>
  );
}
