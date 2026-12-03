import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, parseBody, requireApiContext } from "@/lib/api";
import { aiConfigured } from "@/lib/env";
import { answerQuestion } from "@/lib/ai/assistant";

export const dynamic = "force-dynamic";

const chatSchema = z.object({
  conversationId: z.string().uuid().optional(),
  message: z.string().min(1).max(4000),
});

export async function POST(req: Request) {
  try {
    const { session, workspace } = await requireApiContext();
    const body = await parseBody(req, chatSchema);
    if (!aiConfigured()) {
      return NextResponse.json(
        { error: "AI is not configured", hint: "Set AI_PROVIDER (e.g. groq) and AI_API_KEY to enable the assistant." },
        { status: 409 }
      );
    }
    const result = await answerQuestion({
      workspaceId: workspace.id,
      userId: session.user.id,
      question: body.message,
      conversationId: body.conversationId,
    });
    if (!result) {
      return NextResponse.json({ error: "The AI provider did not return an answer. Nothing was stored." }, { status: 502 });
    }
    return NextResponse.json(result);
  } catch (e) {
    return handleApiError(e);
  }
}
