"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface Prefs {
  inApp: { enabled: boolean; minImportance: number };
  email: { digest: "instant" | "daily" | "weekly" | "off"; minImportance: number };
  emailConfigured: boolean;
}

export function NotificationPrefs() {
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch("/api/notifications/preferences").then((r) => r.json()).then(setPrefs);
  }, []);

  if (!prefs) return null;

  async function save() {
    if (!prefs) return;
    setBusy(true);
    setSaved(false);
    await fetch("/api/notifications/preferences", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ inApp: prefs.inApp, email: prefs.email }),
    });
    setBusy(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Notification preferences</CardTitle>
        <CardDescription>Applies to you in this workspace. Importance scores run 0-100; pricing changes score ~85, headlines ~75.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={prefs.inApp.enabled}
              onChange={(e) => setPrefs({ ...prefs, inApp: { ...prefs.inApp, enabled: e.target.checked } })}
            />
            In-app notifications
          </label>
          <label className="flex items-center gap-2 text-xs text-[var(--color-muted-foreground)]">
            Min importance
            <input
              type="number" min={0} max={100}
              className="h-8 w-16 rounded-md border bg-[var(--color-card)] px-2 text-sm"
              value={prefs.inApp.minImportance}
              onChange={(e) => setPrefs({ ...prefs, inApp: { ...prefs.inApp, minImportance: Number(e.target.value) || 0 } })}
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            Email digest
            <select
              className="h-8 rounded-md border bg-[var(--color-card)] px-2 text-sm"
              value={prefs.email.digest}
              onChange={(e) => setPrefs({ ...prefs, email: { ...prefs.email, digest: e.target.value as Prefs["email"]["digest"] } })}
            >
              <option value="off">Off</option>
              <option value="instant">Instant (every change)</option>
              <option value="daily">Daily digest</option>
              <option value="weekly">Weekly digest</option>
            </select>
          </label>
          {prefs.email.digest !== "off" && !prefs.emailConfigured && (
            <p className="text-xs text-[var(--color-warning)]">SMTP is not configured on this server, so emails will not actually send yet.</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={save} disabled={busy}>{busy ? "Saving..." : "Save preferences"}</Button>
          {saved && <span className="text-xs text-[var(--color-muted-foreground)]">Saved.</span>}
        </div>
      </CardContent>
    </Card>
  );
}
