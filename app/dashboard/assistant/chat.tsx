"use client";

import { useState } from "react";
import { splitAnswer, type CitationRef } from "@/lib/ai/render-citations";

type Citation = CitationRef;
interface Msg { role: "user" | "assistant"; content: string; citations?: Citation[] }

const SUGGESTIONS = [
  "Which competitors changed their pricing recently?",
  "Compare the pricing plans of my competitors.",
  "What changed on competitor pages this week?",
];

function citationHref(c: Citation): string {
  if (c.kind === "competitor") return `/dashboard/competitors/${c.id}`;
  if (c.kind === "change") return "/dashboard/activity";
  if (c.kind === "plan") return "/dashboard/pricing";
  return "/dashboard/competitors";
}

export function AssistantChat({ initialConversationId, initialMessages }: {
  initialConversationId: string | null;
  initialMessages: Msg[];
}) {
  const [conversationId, setConversationId] = useState(initialConversationId);
  const [messages, setMessages] = useState<Msg[]>(initialMessages);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    setBusy(true);
    setError("");
    setInput("");
    setMessages((m) => [...m, { role: "user", content: message }]);
    try {
      const res = await fetch("/api/assistant/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ conversationId: conversationId || undefined, message }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "The assistant could not answer. Nothing was stored.");
        setMessages((m) => m.slice(0, -1));
        return;
      }
      setConversationId(data.conversationId);
      setMessages((m) => [...m, { role: "assistant", content: data.answer, citations: data.citations }]);
    } catch {
      setError("Network error - the assistant could not be reached.");
      setMessages((m) => m.slice(0, -1));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3">
        {messages.length === 0 && (
          <div className="flex flex-col gap-2 rounded-lg border border-[var(--color-border)] p-4 text-sm">
            <p className="text-[var(--color-muted-foreground)]">
              Ask about your monitored competitors. Answers use only your captured data and cite it.
            </p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" onClick={() => send(s)}
                  className="rounded-full border border-[var(--color-border)] px-3 py-1 text-xs text-[var(--color-muted-foreground)] transition hover:text-foreground">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "ml-auto max-w-[80%] rounded-lg bg-[var(--color-accent)] px-3 py-2 text-sm text-[var(--color-accent-foreground)]" : "max-w-[85%] rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm"}>
            {m.role === "assistant" ? (
              <p className="whitespace-pre-wrap">
                {splitAnswer(m.content, m.citations || []).map((part, k) =>
                  part.type === "text" ? (
                    <span key={k}>{part.text}</span>
                  ) : (
                    <sup key={k} className="mx-0.5 rounded bg-[var(--color-muted)] px-1 py-0.5 text-[10px] font-medium text-[var(--color-muted-foreground)]">
                      {part.index}
                    </sup>
                  )
                )}
              </p>
            ) : (
              <p className="whitespace-pre-wrap">{m.content}</p>
            )}
            {m.citations && m.citations.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5 border-t border-[var(--color-border)] pt-2">
                {m.citations.map((c, j) => (
                  <a key={j} href={citationHref(c)}
                    className="rounded-full bg-[var(--color-muted)] px-2 py-0.5 text-xs text-[var(--color-muted-foreground)] transition hover:text-foreground">
                    <span className="mr-1 font-medium">{j + 1}</span>
                    {c.kind}: {c.label.length > 40 ? `${c.label.slice(0, 40)}...` : c.label}
                  </a>
                ))}
              </div>
            )}
          </div>
        ))}
        {busy && <p className="text-xs text-[var(--color-muted-foreground)]">Thinking over your captured data...</p>}
        {error && <p className="text-xs text-red-400">{error}</p>}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about your competitors..."
          className="flex-1 rounded-md border border-[var(--color-border)] bg-transparent px-3 py-2 text-sm outline-none focus:border-[var(--color-accent)]"
        />
        <button type="submit" disabled={busy || !input.trim()}
          className="rounded-md bg-[var(--color-accent)] px-4 py-2 text-sm font-medium text-[var(--color-accent-foreground)] disabled:opacity-50">
          Ask
        </button>
      </form>
    </div>
  );
}
