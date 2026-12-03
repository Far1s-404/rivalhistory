"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function DemoLoadButton({ label = "Load demo data" }: { label?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <button disabled={busy} className="h-8 rounded-md border px-3 text-xs font-medium hover:bg-[var(--color-muted)] disabled:opacity-60"
        onClick={async () => {
          setBusy(true); setErr(null);
          const r = await fetch("/api/demo", { method: "POST" });
          setBusy(false);
          if (!r.ok) setErr((await r.json().catch(() => ({}))).error ?? "Could not load demo data");
          else router.refresh();
        }}>
        {busy ? "Loading demo data..." : label}
      </button>
      {err && <span className="text-xs text-red-400">{err}</span>}
    </span>
  );
}

/** The one Clear implementation (banner and Settings): asks first, then removes demo data only. */
export function DemoClearButton({ tone = "banner" }: { tone?: "banner" | "plain" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const yes = tone === "banner" ? "h-7 rounded-md bg-amber-500 px-2.5 text-xs font-medium text-black disabled:opacity-60" : "h-8 rounded-md bg-amber-500 px-3 text-xs font-medium text-black disabled:opacity-60";
  const no = tone === "banner" ? "h-7 rounded-md border border-amber-500/40 px-2.5 text-xs" : "h-8 rounded-md border px-3 text-xs";
  const start = tone === "banner" ? "h-7 rounded-md border border-amber-500/40 px-2.5 text-xs font-medium hover:bg-amber-500/10" : "h-8 rounded-md border px-3 text-xs font-medium hover:bg-[var(--color-muted)]";
  if (!confirm) return <button className={start} onClick={() => setConfirm(true)}>Clear demo data</button>;
  return (
    <span className="inline-flex items-center gap-2 text-xs">
      <span>Remove all demo data?</span>
      <button disabled={busy} className={yes}
        onClick={async () => { setBusy(true); await fetch("/api/demo", { method: "DELETE" }); setBusy(false); setConfirm(false); router.refresh(); }}>
        {busy ? "Clearing..." : "Yes, clear it"}
      </button>
      <button className={no} onClick={() => setConfirm(false)}>Cancel</button>
    </span>
  );
}

export function DemoBanner({ competitors }: { competitors: number }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
      <span className="font-medium uppercase tracking-wide text-amber-400">Demo</span>
      <span className="mr-auto">Demo data is loaded: {competitors} fictional competitors with about 8 weeks of history. Your real competitors are not affected, and clearing never deletes a report.</span>
      <DemoClearButton />
    </div>
  );
}
