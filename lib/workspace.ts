import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { logger } from "./logger";

function slugify(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 40) || "workspace";
}

/** Returns the user's first workspace; creates a personal one if none exists. */
export async function getOrCreateWorkspace(userId: string, userName: string) {
  const db = getDb();
  const membership = await db
    .select({ workspace: schema.workspaces })
    .from(schema.workspaceMembers)
    .innerJoin(schema.workspaces, eq(schema.workspaceMembers.workspaceId, schema.workspaces.id))
    .where(eq(schema.workspaceMembers.userId, userId))
    .limit(1);
  if (membership[0]) return membership[0].workspace;

  const base = slugify(userName);
  let slug = base;
  for (let i = 2; ; i++) {
    const clash = await db.select({ id: schema.workspaces.id }).from(schema.workspaces).where(eq(schema.workspaces.slug, slug)).limit(1);
    if (!clash[0]) break;
    slug = `${base}-${i}`;
  }
  const [ws] = await db.insert(schema.workspaces).values({ name: `${userName}'s workspace`, slug, createdBy: userId }).returning();
  await db.insert(schema.workspaceMembers).values({ workspaceId: ws.id, userId, role: "owner" });
  logger.info({ workspaceId: ws.id, userId }, "created personal workspace");
  return ws;
}
