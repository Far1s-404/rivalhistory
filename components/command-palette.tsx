"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";

interface Item { id: string; label: string; hint: string; href: string }

export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
      if (e.key === "Escape") setOpen(false);
      if (e.type === "keydown" && (e.target as HTMLElement)?.dataset?.openPalette !== undefined) return;
    }
    function onOpen() { setOpen(true); }
    window.addEventListener("keydown", onKey);
    window.addEventListener("open-command-palette", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("open-command-palette", onOpen);
    };
  }, []);

  useEffect(() => {
    if (open) {
      setQ("");
      setItems([]);
      setIndex(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  useEffect(() => {
    if (!open || q.trim().length === 0) { setItems([]); return; }
    setLoading(true);
    const t = setTimeout(async () => {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q.trim())}`);
      if (!res.ok) { setLoading(false); return; }
      const d = await res.json();
      const next: Item[] = [
        ...(d.competitors ?? []).map((c: { id: string; name: string; domain: string }) => ({
          id: `c-${c.id}`, label: c.name, hint: c.domain, href: `/dashboard/competitors/${c.id}`,
        })),
        ...(d.pages ?? []).map((p: { id: string; url: string; competitorId: string }) => ({
          id: `p-${p.id}`, label: p.url, hint: "Monitored page", href: `/dashboard/competitors/${p.competitorId}`,
        })),
      ];
      setItems(next);
      setIndex(0);
      setLoading(false);
    }, 200);
    return () => clearTimeout(t);
  }, [q, open]);

  function go(item: Item) {
    setOpen(false);
    router.push(item.href);
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 pt-[15vh]" onClick={() => setOpen(false)}>
      <div className="w-full max-w-lg rounded-lg border bg-[var(--color-card)] shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b px-3">
          <Search size={15} className="text-[var(--color-muted-foreground)]" />
          <input
            ref={inputRef}
            className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--color-muted-foreground)]"
            placeholder="Search competitors and pages..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setIndex((i) => Math.min(i + 1, items.length - 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setIndex((i) => Math.max(i - 1, 0)); }
              if (e.key === "Enter" && items[index]) go(items[index]);
            }}
          />
        </div>
        <div className="max-h-72 overflow-y-auto p-1.5">
          {q.trim() && !loading && items.length === 0 && (
            <p className="px-2 py-6 text-center text-xs text-[var(--color-muted-foreground)]">No matches for "{q}".</p>
          )}
          {items.map((item, i) => (
            <button
              key={item.id}
              className={`flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left text-sm ${i === index ? "bg-[var(--color-muted)]" : ""}`}
              onMouseEnter={() => setIndex(i)}
              onClick={() => go(item)}
            >
              <span className="truncate">{item.label}</span>
              <span className="shrink-0 text-xs text-[var(--color-muted-foreground)]">{item.hint}</span>
            </button>
          ))}
          {!q.trim() && (
            <p className="px-2 py-6 text-center text-xs text-[var(--color-muted-foreground)]">
              Type to search. Arrow keys to move, Enter to open.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
