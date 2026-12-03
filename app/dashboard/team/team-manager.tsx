"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface Member { userId: string; name: string; email: string; role: string; isYou: boolean }
interface Invitation { id: string; email: string; role: string; expiresAt: string }

export function TeamManager({ members, invitations, canManage }: { members: Member[]; invitations: Invitation[]; canManage: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("member");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [lastLink, setLastLink] = useState<{ link: string; emailed: boolean } | null>(null);

  async function call(path: string, init?: RequestInit) {
    setBusy(true);
    setError("");
    const res = await fetch(path, { headers: { "content-type": "application/json" }, ...init });
    setBusy(false);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "Action failed");
      return null;
    }
    router.refresh();
    return res.json().catch(() => ({}));
  }

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    const d = await call("/api/workspace/invitations", { method: "POST", body: JSON.stringify({ email, role }) });
    if (d) {
      setLastLink({ link: d.link, emailed: d.emailed });
      setEmail("");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        {members.map((m) => (
          <div key={m.userId} className="flex flex-wrap items-center gap-3 rounded-md border p-3 text-sm">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{m.name}{m.isYou && <span className="text-[var(--color-muted-foreground)]"> (you)</span>}</p>
              <p className="text-xs text-[var(--color-muted-foreground)]">{m.email}</p>
            </div>
            {canManage && !m.isYou && m.role !== "owner" ? (
              <>
                <select
                  className="h-8 rounded-md border bg-[var(--color-card)] px-2 text-xs"
                  value={m.role}
                  disabled={busy}
                  onChange={(e) => call("/api/workspace/members", { method: "PATCH", body: JSON.stringify({ userId: m.userId, role: e.target.value }) })}
                >
                  <option value="admin">Admin</option>
                  <option value="member">Member</option>
                  <option value="viewer">Viewer</option>
                </select>
                <Button size="sm" variant="ghost" disabled={busy} className="text-[var(--color-destructive)]"
                  onClick={() => call(`/api/workspace/members?userId=${m.userId}`, { method: "DELETE" })}>
                  Remove
                </Button>
              </>
            ) : (
              <span className="rounded-md border px-2 py-0.5 text-xs capitalize text-[var(--color-muted-foreground)]">{m.role}</span>
            )}
          </div>
        ))}
      </div>

      {canManage && (
        <form onSubmit={invite} className="flex flex-wrap items-center gap-2 border-t pt-3">
          <Input type="email" className="min-w-0 flex-1" placeholder="teammate@email.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <select className="h-9 rounded-md border bg-[var(--color-card)] px-2 text-sm" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="admin">Admin</option>
            <option value="member">Member</option>
            <option value="viewer">Viewer</option>
          </select>
          <Button type="submit" size="sm" disabled={busy}>{busy ? "Inviting..." : "Invite"}</Button>
        </form>
      )}
      {error && <p className="text-xs text-[var(--color-destructive)]">{error}</p>}
      {lastLink && (
        <div className="rounded-md border bg-[var(--color-card)] p-3 text-xs">
          {lastLink.emailed ? (
            <p className="text-[var(--color-muted-foreground)]">Invitation email sent.</p>
          ) : (
            <>
              <p className="text-[var(--color-muted-foreground)]">Email is not configured, so share this invite link manually (expires in 7 days):</p>
              <p className="mt-1 select-all break-all font-mono">{lastLink.link}</p>
            </>
          )}
        </div>
      )}

      {invitations.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t pt-3">
          <p className="text-xs font-medium text-[var(--color-muted-foreground)]">Pending invitations</p>
          {invitations.map((i) => (
            <div key={i.id} className="flex items-center gap-3 rounded-md border p-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <p className="truncate">{i.email}</p>
                <p className="text-xs text-[var(--color-muted-foreground)] capitalize">{i.role} · expires {new Date(i.expiresAt).toLocaleDateString()}</p>
              </div>
              {canManage && (
                <Button size="sm" variant="ghost" disabled={busy}
                  onClick={() => call(`/api/workspace/invitations?id=${i.id}`, { method: "DELETE" })}>
                  Revoke
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
