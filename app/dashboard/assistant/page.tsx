import { desc, eq } from "drizzle-orm";
import { requireUser } from "@/lib/session";
import { getOrCreateWorkspace } from "@/lib/workspace";
import { getDb, schema } from "@/db/client";
import { aiConfigured } from "@/lib/env";
import { Card } from "@/components/ui/card";
import { AssistantChat } from "./chat";

export const dynamic = "force-dynamic";

export default async function AssistantPage() {
  const session = await requireUser();
  const workspace = await getOrCreateWorkspace(session.user.id, session.user.name);
  const db = getDb();

  const [convo] = await db
    .select()
    .from(schema.aiConversations)
    .where(eq(schema.aiConversations.workspaceId, workspace.id))
    .orderBy(desc(schema.aiConversations.updatedAt))
    .limit(1);
  const messages = convo
    ? await db.select().from(schema.aiMessages).where(eq(schema.aiMessages.conversationId, convo.id)).orderBy(schema.aiMessages.createdAt).limit(50)
    : [];

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">AI Research Assistant</h1>
        <p className="text-sm text-[var(--color-muted-foreground)]">
          Ask questions about your monitored competitors. Answers are grounded in your captured data with citations.
        </p>
      </div>
      {aiConfigured() ? (
        <Card className="p-4">
          <AssistantChat
            initialConversationId={convo?.id || null}
            initialMessages={messages.map((m) => ({ role: m.role as "user" | "assistant", content: m.content, citations: m.citations }))}
          />
        </Card>
      ) : (
        <Card className="p-8 text-center text-sm text-[var(--color-muted-foreground)]">
          The assistant is off. Set AI_PROVIDER (for example groq) and AI_API_KEY in your environment to enable it.
          A free-tier Groq key is enough. Until then, no questions are sent anywhere.
        </Card>
      )}
    </div>
  );
}
