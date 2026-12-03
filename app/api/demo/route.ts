import { NextResponse } from "next/server";
import { handleApiError, requireApiContext } from "@/lib/api";
import { clearDemo, demoStatus, loadDemo } from "@/lib/demo/load";

export async function GET() {
  try {
    const { workspace } = await requireApiContext();
    return NextResponse.json(await demoStatus(workspace.id));
  } catch (e) { return handleApiError(e); }
}

/** Loads the fictional demo competitors into the current workspace. Only ever runs when the user clicks the button. */
export async function POST() {
  try {
    const { workspace } = await requireApiContext();
    return NextResponse.json(await loadDemo(workspace.id));
  } catch (e) { return handleApiError(e); }
}

/** Removes demo data only: demo competitors and everything under them, their stored files, queue jobs and demo reports. */
export async function DELETE() {
  try {
    const { workspace } = await requireApiContext();
    return NextResponse.json(await clearDemo(workspace.id));
  } catch (e) { return handleApiError(e); }
}
