import { NextResponse } from "next/server";
import { handleApiError, requireApiContext } from "@/lib/api";
import { deliverHeartbeat, HEARTBEAT_MS } from "@/lib/heartbeat";

/** On-demand copy of the weekly summary for the last 7 days, for the caller only, in-app only. The automatic weekly one is unaffected. */
export async function POST() {
  try {
    const { session, workspace } = await requireApiContext();
    const end = new Date();
    const start = new Date(end.getTime() - HEARTBEAT_MS);
    const r = await deliverHeartbeat(workspace.id, start, end, `summary-now-${end.toISOString()}`, { emailCopy: false, onlyUserId: session.user.id });
    return NextResponse.json({ title: r.title, body: r.body, summary: r.summary });
  } catch (e) {
    return handleApiError(e);
  }
}
