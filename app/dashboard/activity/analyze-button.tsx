"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/**
 * On-demand AI analysis for one change. When AI is not configured the parent
 * page renders the honest "not configured" note instead of this button.
 */
export function AnalyzeButton({ changeId }: { changeId: string }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "working" | "failed">("idle");

  async function run() {
    setState("working");
    try {
      const res = await fetch(`/api/changes/${changeId}/analyze`, { method: "POST" });
      if (!res.ok) {
        setState("failed");
        return;
      }
      router.refresh();
    } catch {
      setState("failed");
    }
  }

  if (state === "failed") {
    return (
      <span className="text-xs text-[var(--color-muted-foreground)]">
        AI analysis unavailable right now - nothing was stored.
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={run}
      disabled={state === "working"}
      className="rounded-md border border-[var(--color-border)] px-2 py-0.5 text-xs text-[var(--color-muted-foreground)] transition hover:text-foreground disabled:opacity-50"
    >
      {state === "working" ? "Analyzing..." : "Analyze with AI"}
    </button>
  );
}
