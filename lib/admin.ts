/** Platform admin guard. Admins are named by ADMIN_EMAILS (comma-separated).
 * Unset means the admin area is honestly not configured, never open to all. */
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { env } from "@/lib/env";

export function adminConfigured() {
  return env.adminEmails.length > 0;
}

export function isAdminEmail(email: string | undefined | null) {
  return Boolean(email) && env.adminEmails.includes(email!.toLowerCase());
}

export async function requireAdmin() {
  const session = await requireUser();
  if (!adminConfigured() || !isAdminEmail(session.user.email)) redirect("/dashboard");
  return session;
}
