import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { getSession } from "./session";
import { getOrCreateWorkspace } from "./workspace";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function requireApiContext() {
  const session = await getSession();
  if (!session) throw new ApiError(401, "Not authenticated");
  const workspace = await getOrCreateWorkspace(session.user.id, session.user.name);
  return { session, workspace };
}

export async function parseBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    throw new ApiError(400, "Invalid JSON body");
  }
  try {
    return schema.parse(json);
  } catch (e) {
    if (e instanceof ZodError) throw new ApiError(400, e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    throw e;
  }
}

export function handleApiError(e: unknown) {
  if (e instanceof ApiError) return NextResponse.json({ error: e.message }, { status: e.status });
  console.error(e);
  return NextResponse.json({ error: "Internal error" }, { status: 500 });
}
