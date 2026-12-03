import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { handleApiError, parseBody, requireApiContext } from "@/lib/api";

const body = z.object({ days: z.union([z.literal(30), z.literal(90), z.literal(180), z.literal(365), z.null()]) });

/** Sets how long every version keeps its screenshots. null = keep everything. Only screenshots are ever thinned. */
export async function PATCH(req: Request) {
  try {
    const { workspace } = await requireApiContext();
    const { days } = await parseBody(req, body);
    await getDb().update(schema.workspaces).set({ imageRetentionDays: days }).where(eq(schema.workspaces.id, workspace.id));
    return NextResponse.json({ days });
  } catch (e) {
    return handleApiError(e);
  }
}
