"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function AddPageForm({ competitorId }: { competitorId: string }) {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    const res = await fetch(`/api/competitors/${competitorId}/pages`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: url.startsWith("http") ? url : `https://${url}` }),
    });
    setLoading(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Could not add page");
      return;
    }
    setUrl("");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="mt-2 flex flex-wrap items-center gap-2 border-t pt-3">
      <Input
        className="min-w-0 flex-1"
        placeholder="https://competitor.com/pricing"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        required
      />
      <Button type="submit" size="sm" disabled={loading}>{loading ? "Adding..." : "Add page"}</Button>
      {error && <p className="w-full text-xs text-[var(--color-destructive)]">{error}</p>}
    </form>
  );
}

export function PageRowActions({ pageId, status }: { pageId: string; status: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function patch(body: Record<string, unknown>) {
    setBusy(true);
    await fetch(`/api/pages/${pageId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="flex items-center gap-2">
      <Button size="sm" variant="outline" disabled={busy} onClick={() => patch({ crawlNow: true })}>
        Check now
      </Button>
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => patch({ status: status === "paused" ? "active" : "paused" })}>
        {status === "paused" ? "Resume" : "Pause"}
      </Button>
    </div>
  );
}

/** One watched page: plain summary up front; frequency, dates and ignore rules
 * live behind the Advanced toggle. */
export function PageRow(props: {
  pageId: string; url: string; category: string; status: string; frequency: string;
  versions: number; lastCrawledAt: string | null; lastError: string | null; note?: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const statusColor: Record<string, string> = {
    active: "text-[var(--color-success)]",
    paused: "text-[var(--color-muted-foreground)]",
    error: "text-[var(--color-destructive)]",
    pending: "text-[var(--color-warning)]",
  };

  async function patch(body: Record<string, unknown>) {
    setBusy(true);
    await fetch(`/api/pages/${props.pageId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="rounded-md border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{props.url}</p>
          <p className="text-xs text-[var(--color-muted-foreground)]">
            <span className="capitalize">{props.category.replace("_", " ")}</span>
            {" · "}
            <span className={statusColor[props.status] ?? ""}>{props.status === "pending" ? "first check queued" : props.status}</span>
            {" · "}{props.versions} version{props.versions === 1 ? "" : "s"}
            {props.lastError && <span className="text-[var(--color-destructive)]"> · {props.lastError}</span>}
          </p>
          {props.note && (
            <p className="mt-1 text-xs text-[var(--color-warning)]" data-testid="page-note">
              {props.note}
              {props.status !== "paused" && (
                <button type="button" disabled={busy} onClick={() => patch({ status: "paused" })} className="ml-2 underline hover:text-foreground">Stop watching</button>
              )}
            </p>
          )}
        </div>
        <PageRowActions pageId={props.pageId} status={props.status} />
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="text-xs text-[var(--color-muted-foreground)] hover:text-foreground"
        >
          {open ? "Advanced ▴" : "Advanced ▾"}
        </button>
      </div>
      {open && (
        <div className="mt-3 flex flex-col gap-3 border-t pt-3">
          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--color-muted-foreground)]">
            <label className="flex items-center gap-1.5">
              Check
              <select
                className="h-7 rounded-md border bg-[var(--color-card)] px-1.5 text-xs"
                value={props.frequency}
                disabled={busy}
                onChange={(e) => patch({ frequency: e.target.value })}
              >
                <option value="hourly">hourly</option>
                <option value="every_6_hours">every 6 hours</option>
                <option value="every_12_hours">every 12 hours</option>
                <option value="daily">daily</option>
                <option value="weekly">weekly</option>
              </select>
            </label>
            {props.lastCrawledAt && <span>last checked {new Date(props.lastCrawledAt).toLocaleString()}</span>}
          </div>
          <PageIgnoreRules pageId={props.pageId} />
        </div>
      )}
    </div>
  );
}

interface IgnoreRule {
  id: string;
  selector: string;
}

export function PageIgnoreRules({ pageId }: { pageId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [rules, setRules] = useState<IgnoreRule[] | null>(null);
  const [selector, setSelector] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    const res = await fetch(`/api/pages/${pageId}/ignore-rules`);
    if (res.ok) setRules((await res.json()).rules ?? []);
  }

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next && rules === null) await load();
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const res = await fetch(`/api/pages/${pageId}/ignore-rules`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ selector }),
    });
    setBusy(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Could not add rule");
      return;
    }
    setSelector("");
    await load();
    router.refresh();
  }

  async function remove(ruleId: string) {
    setBusy(true);
    await fetch(`/api/pages/${pageId}/ignore-rules?ruleId=${ruleId}`, { method: "DELETE" });
    setBusy(false);
    await load();
    router.refresh();
  }

  return (
    <div className="w-full">
      <button type="button" onClick={toggle} className="text-xs text-[var(--color-muted-foreground)] hover:text-foreground">
        {open ? "▾" : "▸"} Ignore rules{rules && rules.length > 0 ? ` (${rules.length})` : ""}
      </button>
      {open && (
        <div className="mt-2 rounded-md border bg-[var(--color-card)] p-3">
          <p className="text-xs text-[var(--color-muted-foreground)]">
            CSS selectors removed before change detection - use for banners, chat widgets, rotating promos.
          </p>
          {rules === null ? (
            <p className="mt-2 text-xs text-[var(--color-muted-foreground)]">Loading...</p>
          ) : rules.length === 0 ? (
            <p className="mt-2 text-xs text-[var(--color-muted-foreground)]">No ignore rules yet.</p>
          ) : (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {rules.map((r) => (
                <span key={r.id} className="flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-xs">
                  {r.selector}
                  <button type="button" disabled={busy} onClick={() => remove(r.id)} className="text-[var(--color-muted-foreground)] hover:text-[var(--color-destructive)]" aria-label={`Remove ${r.selector}`}>
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
          <form onSubmit={add} className="mt-2 flex gap-2">
            <Input
              className="h-8 min-w-0 flex-1 font-mono text-xs"
              placeholder=".cookie-banner, #chat-widget, .promo-carousel"
              value={selector}
              onChange={(e) => setSelector(e.target.value)}
              required
            />
            <Button type="submit" size="sm" disabled={busy}>{busy ? "Adding..." : "Add rule"}</Button>
          </form>
          {error && <p className="mt-1 text-xs text-[var(--color-destructive)]">{error}</p>}
        </div>
      )}
    </div>
  );
}

interface CompetitorEditProps {
  id: string;
  name: string;
  importance: string;
  industry: string | null;
  tags: string[] | null;
  notes: string | null;
  archived: boolean;
}

export function CompetitorActions(props: CompetitorEditProps) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [form, setForm] = useState({
    name: props.name,
    importance: props.importance,
    industry: props.industry ?? "",
    tags: (props.tags ?? []).join(", "),
    notes: props.notes ?? "",
  });

  async function patch(body: Record<string, unknown>) {
    setBusy(true);
    setError("");
    const res = await fetch(`/api/competitors/${props.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    setBusy(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Could not save");
      return false;
    }
    router.refresh();
    return true;
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const ok = await patch({
      name: form.name.trim(),
      importance: form.importance,
      industry: form.industry.trim() || undefined,
      notes: form.notes,
      tags: form.tags.split(",").map((t) => t.trim()).filter(Boolean),
    });
    if (ok) setEditing(false);
  }

  async function doDelete() {
    setBusy(true);
    const res = await fetch(`/api/competitors/${props.id}`, { method: "DELETE" });
    setBusy(false);
    if (res.ok) router.push("/dashboard/competitors");
    else setError("Could not delete");
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        {props.archived && (
          <span className="rounded-md border px-2 py-0.5 text-xs text-[var(--color-warning)]">Archived - monitoring stopped</span>
        )}
        <Button size="sm" variant="outline" disabled={busy} onClick={() => setEditing((v) => !v)}>
          {editing ? "Cancel" : "Edit"}
        </Button>
        <Button
          size="sm" variant="outline" disabled={busy}
          onClick={() => patch({ archive: !props.archived })}
        >
          {props.archived ? "Restore" : "Archive"}
        </Button>
        {confirmDelete ? (
          <>
            <Button size="sm" variant="outline" disabled={busy} onClick={doDelete} className="border-[var(--color-destructive)] text-[var(--color-destructive)]">
              Confirm delete
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmDelete(false)}>Keep</Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmDelete(true)} className="text-[var(--color-destructive)]">
            Delete
          </Button>
        )}
      </div>
      {error && <p className="text-xs text-[var(--color-destructive)]">{error}</p>}
      {editing && (
        <form onSubmit={save} className="mt-1 flex max-w-xl flex-col gap-2 rounded-md border bg-[var(--color-card)] p-3">
          <label className="text-xs text-[var(--color-muted-foreground)]">Name
            <Input className="mt-1" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required maxLength={120} />
          </label>
          <div className="flex gap-2">
            <label className="flex-1 text-xs text-[var(--color-muted-foreground)]">Importance
              <select className="mt-1 h-9 w-full rounded-md border bg-[var(--color-card)] px-2 text-sm" value={form.importance} onChange={(e) => setForm({ ...form, importance: e.target.value })}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </label>
            <label className="flex-1 text-xs text-[var(--color-muted-foreground)]">Industry
              <Input className="mt-1" value={form.industry} onChange={(e) => setForm({ ...form, industry: e.target.value })} maxLength={120} placeholder="e.g. Dev tools" />
            </label>
          </div>
          <label className="text-xs text-[var(--color-muted-foreground)]">Tags (comma separated)
            <Input className="mt-1" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="direct, pricing-watch, enterprise" />
          </label>
          <label className="text-xs text-[var(--color-muted-foreground)]">Notes
            <textarea
              className="mt-1 min-h-20 w-full rounded-md border bg-[var(--color-card)] px-3 py-2 text-sm outline-none focus:border-[var(--color-accent)]"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              maxLength={5000}
              placeholder="Why this competitor matters, what to watch..."
            />
          </label>
          <div>
            <Button type="submit" size="sm" disabled={busy}>{busy ? "Saving..." : "Save changes"}</Button>
          </div>
        </form>
      )}
    </div>
  );
}
