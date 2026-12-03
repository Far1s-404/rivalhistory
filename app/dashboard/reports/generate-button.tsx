"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function GenerateButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function generate(periodDays: 7 | 30 | 90) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ periodDays }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Report generation failed.");
        return;
      }
      router.push(`/dashboard/reports/${data.id}`);
      router.refresh();
    } catch {
      setError("Network error - report was not generated.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      {error && <span className="text-xs text-red-400">{error}</span>}
      <button type="button" onClick={() => generate(7)} disabled={busy}
        className="rounded-md bg-[var(--color-accent)] px-3 py-1.5 text-sm font-medium text-[var(--color-accent-foreground)] disabled:opacity-50">
        {busy ? "Generating..." : "Generate 7-day report"}
      </button>
      <button type="button" onClick={() => generate(30)} disabled={busy}
        className="rounded-md border border-[var(--color-border)] px-3 py-1.5 text-sm text-[var(--color-muted-foreground)] transition hover:text-foreground disabled:opacity-50">
        30 days
      </button>
      <button type="button" onClick={() => generate(90)} disabled={busy}
        className="rounded-md border border-[var(--color-border)] px-3 py-1.5 text-sm text-[var(--color-muted-foreground)] transition hover:text-foreground disabled:opacity-50">
        90 days
      </button>
    </div>
  );
}
