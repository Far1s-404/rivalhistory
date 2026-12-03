"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface Status {
  competitor: { id: string; name: string };
  capturesDone: number;
  capturesTotal: number;
  products: number;
  pages: { id: string; status: string; lastError: string | null }[];
}

type Phase =
  | { kind: "idle" }
  | { kind: "working"; competitorId: string; name: string }
  | { kind: "error"; message: string; competitorId?: string };

/** First run: paste one competitor URL, we discover and watch the sensible
 * pages, run the first captures, then land on their products and prices. */
export function FirstRun() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [status, setStatus] = useState<Status | null>(null);
  const [dots, setDots] = useState("");
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current); }, []);

  useEffect(() => {
    if (phase.kind !== "working") return;
    const t = setInterval(() => setDots((d) => (d.length >= 3 ? "" : d + ".")), 500);
    return () => clearInterval(t);
  }, [phase.kind]);

  // hard stop: if captures are not done within 3 minutes, land on the
  // competitor page where each page shows its own honest status
  useEffect(() => {
    if (phase.kind !== "working") return;
    const t = setTimeout(() => router.push(`/dashboard/competitors/${phase.competitorId}`), 180_000);
    return () => clearTimeout(t);
  }, [phase, router]);

  // finished: all captures done - send them to the right screen once
  useEffect(() => {
    if (phase.kind !== "working" || !status) return;
    if ((status.capturesTotal > 0 && status.capturesDone >= status.capturesTotal) || status.products > 0) {
      if (pollRef.current) clearInterval(pollRef.current);
      const dest = status.products > 0
        ? `/dashboard/products?competitor=${phase.competitorId}`
        : `/dashboard/competitors/${phase.competitorId}`;
      const t = setTimeout(() => router.push(dest), 1200);
      return () => clearTimeout(t);
    }
    // every page failed (blocked or unreachable): stop spinning, say why
    if (status.pages.length > 0 && status.pages.every((p) => p.status === "error")) {
      if (pollRef.current) clearInterval(pollRef.current);
      const msg = status.pages.find((p) => p.lastError)?.lastError;
      setPhase({ kind: "error", competitorId: phase.competitorId, message: msg || "Every first capture failed. Open the competitor to see per-page status." });
    }
  }, [phase, status, router]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/competitors/quick-add", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: url.startsWith("http") ? url : `https://${url}` }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setPhase({ kind: "error", message: data.error || "Could not watch that site" });
      return;
    }
    if (data.alreadyExists) {
      router.push(`/dashboard/competitors/${data.competitor.id}`);
      return;
    }
    setPhase({ kind: "working", competitorId: data.competitor.id, name: data.competitor.name });
    const poll = async () => {
      const r = await fetch(`/api/competitors/${data.competitor.id}/status`);
      if (r.ok) setStatus(await r.json());
    };
    await poll();
    pollRef.current = setInterval(poll, 3000);
  }

  if (phase.kind === "working") {
    const done = status?.capturesDone ?? 0;
    const total = status?.capturesTotal ?? 0;
    const finished = total > 0 && done >= total;
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        {!finished ? (
          <>
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-[var(--color-muted)] border-t-[var(--color-accent)]" />
            <p className="text-sm font-medium">Watching {phase.name}{dots}</p>
            <p className="text-xs text-muted-foreground">
              {total > 0 ? `First captures: ${done} of ${total} pages done` : "Finding the pages worth watching"}
            </p>
          </>
        ) : (
          <>
            <p className="text-sm font-medium">
              {status!.products > 0 ? `Found ${status!.products} product${status!.products === 1 ? "" : "s"} - opening their prices` : "First captures done - opening the competitor"}
            </p>
          </>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <div className="flex gap-2">
        <Input
          className="h-11 flex-1 text-base"
          placeholder="competitor.com"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          required
          autoFocus
        />
        <Button type="submit" size="lg">Watch this competitor</Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Next: we find the pages worth watching (pricing, products, features), capture each one, and open Products & Pricing as soon as we find a price. The first capture takes a minute or two.{" "}
        <a href="/dashboard/getting-started" className="underline">How it works</a>
      </p>
      {phase.kind === "error" && (
        <p className="text-xs text-[var(--color-destructive)]">
          {phase.message}
          {phase.competitorId && (
            <>
              {" "}
              <a href={`/dashboard/competitors/${phase.competitorId}`} className="underline">Open the competitor</a>
            </>
          )}
        </p>
      )}
    </form>
  );
}
