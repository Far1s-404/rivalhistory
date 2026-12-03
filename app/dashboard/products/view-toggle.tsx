"use client";

import { useRouter, useSearchParams } from "next/navigation";

/** Grid/list switch. The choice is saved in a cookie so it stays as the user left it. */
export function ViewToggle({ view }: { view: "grid" | "list" }) {
  const router = useRouter();
  const params = useSearchParams();
  const set = (v: "grid" | "list") => {
    document.cookie = `rh_catalog_view=${v}; path=/; max-age=31536000; samesite=lax`;
    const next = new URLSearchParams(params.toString());
    next.delete("view");
    router.replace(`/dashboard/products?${next.toString()}`);
    router.refresh();
  };
  const btn = (v: "grid" | "list", label: string, icon: React.ReactNode) => (
    <button type="button" onClick={() => set(v)} aria-pressed={view === v} title={label}
      className={`flex h-7 w-8 items-center justify-center rounded-md transition-colors ${view === v ? "bg-[var(--color-muted)] text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
      {icon}
    </button>
  );
  const svg = (children: React.ReactNode) => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
  );
  return (
    <div className="flex items-center gap-0.5 rounded-lg border p-0.5" role="group" aria-label="Catalog view">
      {btn("grid", "Grid view", svg(<><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>))}
      {btn("list", "List view", svg(<><path d="M8 6h13M8 12h13M8 18h13" /><path d="M3 6h.01M3 12h.01M3 18h.01" /></>))}
    </div>
  );
}
