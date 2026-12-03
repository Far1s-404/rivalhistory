import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { handleApiError, parseBody, requireApiContext } from "@/lib/api";
import { emailConfigured } from "@/lib/env";

export async function GET() {
  try {
    const { workspace, session } = await requireApiContext();
    const db = getDb();
    const prefs = await db.select().from(schema.notificationPreferences)
      .where(and(eq(schema.notificationPreferences.workspaceId, workspace.id), eq(schema.notificationPreferences.userId, session.user.id)));
    const inApp = prefs.find((p) => p.channel === "in_app");
    const email = prefs.find((p) => p.channel === "email");
    return NextResponse.json({
      inApp: { enabled: inApp?.enabled ?? true, minImportance: inApp?.minImportance ?? 0 },
      email: { digest: email?.digest ?? "off", minImportance: email?.minImportance ?? 0 },
      emailConfigured: emailConfigured(),
    });
  } catch (e) {
    return handleApiError(e);
  }
}

const putSchema = z.object({
  inApp: z.object({ enabled: z.boolean(), minImportance: z.number().int().min(0).max(100) }),
  email: z.object({ digest: z.enum(["instant", "daily", "weekly", "off"]), minImportance: z.number().int().min(0).max(100) }),
});

export async function PUT(req: Request) {
  try {
    const { workspace, session } = await requireApiContext();
    const body = await parseBody(req, putSchema);
    const db = getDb();
    for (const channel of ["in_app", "email"] as const) {
      const values = channel === "in_app"
        ? { enabled: body.inApp.enabled, minImportance: body.inApp.minImportance, digest: "instant" as const }
        : { enabled: body.email.digest !== "off", minImportance: body.email.minImportance, digest: body.email.digest };
      const [existing] = await db.select().from(schema.notificationPreferences)
        .where(and(
          eq(schema.notificationPreferences.workspaceId, workspace.id),
          eq(schema.notificationPreferences.userId, session.user.id),
          eq(schema.notificationPreferences.channel, channel),
        )).limit(1);
      if (existing) {
        await db.update(schema.notificationPreferences).set(values)
          .where(eq(schema.notificationPreferences.id, existing.id));
      } else {
        await db.insert(schema.notificationPreferences).values({
          workspaceId: workspace.id, userId: session.user.id, channel, ...values,
        });
      }
    }
    return NextResponse.json({ saved: true });
  } catch (e) {
    return handleApiError(e);
  }
}
