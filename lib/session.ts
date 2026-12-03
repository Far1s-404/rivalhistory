import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";

export async function getSession() {
  try {
    return await auth.api.getSession({ headers: await headers() });
  } catch (e) {
    const { dbUnavailableMessage } = await import("./dev-bootstrap");
    const m = dbUnavailableMessage(e);
    if (m) throw new Error(m);
    throw e;
  }
}

export async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}
