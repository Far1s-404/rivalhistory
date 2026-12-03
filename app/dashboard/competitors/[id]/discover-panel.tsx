"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface Discovered {
  url: string;
  category: string;
  alreadyMonitored: boolean;
  allowed?: boolean;
}

const SHOW_FIRST = 10;
const PRODUCT_BATCH = 10;

export function DiscoverPanel({ competitorId }: { competitorId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pages, setPages] = useState<Discovered[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [showAll, setShowAll] = useState(false);
  const [working, setWorking] = useState(false);

  async function discover() {
    setBusy(true);
    setError("");
    setNotice("");
    setSelected(new Set());
    try {
      const res = await fetch(`/api/competitors/${competitorId}/discover`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Discovery failed.");
        return;
      }
      setPages(data.pages || []);
      const auto: { url: string; category: string }[] = data.autoWatched || [];
      if (auto.length > 0) {
        setNotice(
          `Nothing was being watched yet, so we started watching ${auto.length} page${auto.length === 1 ? "" : "s"}: ` +
            auto.map((a) => `${new URL(a.url).pathname === "/" ? "homepage" : new URL(a.url).pathname} (${a.category})`).join(", ") +
            ". Add more from the list below." +
            (data.duplicatesHidden > 0 ? ` ${data.duplicatesHidden} duplicate product URL${data.duplicatesHidden === 1 ? "" : "s"} hidden.` : "")
        );
        router.refresh();
      } else if (data.duplicatesHidden > 0) {
        setNotice(`${data.duplicatesHidden} duplicate product URL${data.duplicatesHidden === 1 ? "" : "s"} hidden (same product under a numbered address, or already watched).`);
      }
    } catch {
      setError("Network error during discovery.");
    } finally {
      setBusy(false);
    }
  }

  async function watch(urls: string[], label: string) {
    if (urls.length === 0) return;
    setWorking(true);
    setError("");
    try {
      const res = await fetch(`/api/competitors/${competitorId}/pages/bulk`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ urls }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not add those pages.");
        return;
      }
      const set = new Set(urls);
      setPages((ps) => (ps ? ps.map((p) => (set.has(p.url) ? { ...p, alreadyMonitored: true } : p)) : ps));
      setSelected(new Set());
      setNotice(`Started watching ${data.added} page${data.added === 1 ? "" : "s"} (${label}).${data.skipped?.length ? ` ${data.skipped.length} skipped (already watched or not allowed).` : ""}`);
      router.refresh();
    } catch {
      setError("Network error.");
    } finally {
      setWorking(false);
    }
  }

  const candidates = (pages || []).filter((p) => !p.alreadyMonitored && p.allowed !== false);
  const productCandidates = candidates.filter((p) => p.category === "products");
  const visible = pages ? (showAll ? pages : pages.slice(0, SHOW_FIRST)) : [];
  const toggle = (url: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(url)) n.delete(url);
      else n.add(url);
      return n;
    });

  const btn = "rounded-md border border-[var(--color-border)] px-2.5 py-1 text-xs transition hover:text-foreground disabled:opacity-50";

  return (
    <div className="flex flex-col gap-2">
      <div>
        <button type="button" onClick={discover} disabled={busy}
          className="rounded-md border border-[var(--color-border)] px-3 py-1.5 text-sm text-[var(--color-muted-foreground)] transition hover:text-foreground disabled:opacity-50">
          {busy ? "Discovering..." : pages ? "Discover pages again" : "Discover pages"}
        </button>
        {error && <span className="ml-2 text-xs text-red-400">{error}</span>}
      </div>
      {notice && <p className="text-sm text-[var(--color-muted-foreground)]">{notice}</p>}
      {pages && pages.length === 0 && (
        <p className="text-sm text-[var(--color-muted-foreground)]">No monitorable pages found via sitemap or links.</p>
      )}
      {pages && pages.length > 0 && (
        <>
          <p className="text-xs text-[var(--color-muted-foreground)]">
            Found {pages.length} page{pages.length === 1 ? "" : "s"}; {candidates.length} not watched yet. Each watched page is checked daily.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btn} disabled={working || selected.size === 0}
              onClick={() => watch([...selected], "selected")}>
              Watch selected{selected.size > 0 ? ` (${selected.size})` : ""}
            </button>
            <button type="button" className={btn} disabled={working || productCandidates.length === 0}
              onClick={() => watch(productCandidates.slice(0, PRODUCT_BATCH).map((p) => p.url), `first ${Math.min(PRODUCT_BATCH, productCandidates.length)} product pages`)}>
              Watch first {PRODUCT_BATCH} products
            </button>
            <button type="button" className={btn} disabled={working || candidates.length === 0}
              onClick={() => {
                if (candidates.length > 15 && !window.confirm(`Watch all ${candidates.length} pages? Each is checked every day.`)) return;
                watch(candidates.map((p) => p.url), "all");
              }}>
              Watch all{candidates.length > 0 ? ` (${candidates.length})` : ""}
            </button>
          </div>
          <ul className="flex flex-col gap-1">
            {visible.map((p) => {
              const blocked = p.allowed === false;
              return (
                <li key={p.url} className="flex items-center gap-2 rounded-md border border-[var(--color-border)] px-2.5 py-1.5 text-sm">
                  {!p.alreadyMonitored && !blocked ? (
                    <input type="checkbox" aria-label={`Select ${p.url}`} checked={selected.has(p.url)} onChange={() => toggle(p.url)} />
                  ) : (
                    <span className="w-[13px]" />
                  )}
                  <span className="truncate">{p.url}</span>
                  <span className="rounded-full bg-[var(--color-muted)] px-2 py-0.5 text-xs capitalize text-[var(--color-muted-foreground)]">{p.category.replace("_", " ")}</span>
                  <span className="ml-auto text-xs text-[var(--color-muted-foreground)]">
                    {p.alreadyMonitored ? "Watching" : blocked ? "Blocked by robots.txt" : ""}
                  </span>
                </li>
              );
            })}
          </ul>
          {pages.length > SHOW_FIRST && (
            <button type="button" className="self-start text-xs text-[var(--color-accent)] hover:underline" onClick={() => setShowAll((v) => !v)}>
              {showAll ? `Show first ${SHOW_FIRST}` : `Show all ${pages.length}`}
            </button>
          )}
        </>
      )}
    </div>
  );
}
