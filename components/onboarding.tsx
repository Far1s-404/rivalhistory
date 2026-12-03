"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const STEPS = ["Workspace", "Your company", "Competitor", "Discover pages", "First capture", "Done"];

interface Discovered { url: string; category: string; alreadyMonitored: boolean; allowed: boolean }

export function Onboarding({ workspaceName, companyName, companyUrl }: { workspaceName: string; companyName: string; companyUrl: string }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [wsName, setWsName] = useState(workspaceName);
  const [coName, setCoName] = useState(companyName);
  const [coUrl, setCoUrl] = useState(companyUrl);
  const [compUrl, setCompUrl] = useState("");
  const [competitorId, setCompetitorId] = useState("");
  const [competitorName, setCompetitorName] = useState("");
  const [discovered, setDiscovered] = useState<Discovered[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [frequency, setFrequency] = useState("daily");
  const [captureState, setCaptureState] = useState<{ total: number; done: number }>({ total: 0, done: 0 });
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current); }, []);

  async function api(path: string, method: string, body?: unknown) {
    const res = await fetch(path, {
      method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Request failed");
    return data;
  }

  async function run(fn: () => Promise<void>) {
    setError("");
    setBusy(true);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  }

  function startPolling(compId: string) {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const { pages } = await api(`/api/competitors/${compId}/pages`, "GET");
        const done = pages.filter((p: { status: string }) => p.status === "active" || p.status === "error").length;
        setCaptureState((s) => ({ ...s, done }));
        if (done >= pages.length && pollRef.current) clearInterval(pollRef.current);
      } catch { /* keep polling */ }
    }, 3000);
  }

  const steps = [
    <Card key="s0">
      <CardHeader><CardTitle>Name your workspace</CardTitle><CardDescription>This is your team&apos;s home in RivalHistory.</CardDescription></CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Input value={wsName} onChange={(e) => setWsName(e.target.value)} placeholder="Workspace name" />
        <Button disabled={busy || !wsName.trim()} onClick={() => run(async () => {
          await api("/api/workspace", "PATCH", { name: wsName.trim() });
          setStep(1);
        })}>Continue</Button>
      </CardContent>
    </Card>,
    <Card key="s1">
      <CardHeader><CardTitle>Your company</CardTitle><CardDescription>Your own site, the baseline your competitors are compared against. Optional for now.</CardDescription></CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Input value={coName} onChange={(e) => setCoName(e.target.value)} placeholder="Company name" />
        <Input value={coUrl} onChange={(e) => setCoUrl(e.target.value)} placeholder="https://yourcompany.com" />
        <div className="flex gap-2">
          <Button disabled={busy} onClick={() => run(async () => {
            await api("/api/workspace", "PATCH", { ...(coName ? { companyName: coName } : {}), ...(coUrl ? { companyUrl: coUrl } : {}) });
            setStep(2);
          })}>Continue</Button>
          <Button variant="ghost" onClick={() => setStep(2)}>Skip</Button>
        </div>
      </CardContent>
    </Card>,
    <Card key="s2">
      <CardHeader><CardTitle>Add your first competitor</CardTitle><CardDescription>Their public website. Name and description are fetched automatically.</CardDescription></CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Input value={compUrl} onChange={(e) => setCompUrl(e.target.value)} placeholder="https://competitor.com" />
        <Button disabled={busy || !compUrl.trim()} onClick={() => run(async () => {
          const { competitor } = await api("/api/competitors", "POST", { url: compUrl.startsWith("http") ? compUrl : `https://${compUrl}` });
          setCompetitorId(competitor.id);
          setCompetitorName(competitor.name);
          const { pages } = await api(`/api/competitors/${competitor.id}/discover`, "POST");
          setDiscovered(pages);
          setSelected(new Set(pages.filter((p: Discovered) => !p.alreadyMonitored && p.allowed && ["homepage", "pricing", "features", "changelog", "blog"].includes(p.category)).slice(0, 8).map((p: Discovered) => p.url)));
          setStep(3);
        })}>{busy ? "Adding & discovering..." : "Add & discover pages"}</Button>
      </CardContent>
    </Card>,
    <Card key="s3">
      <CardHeader>
        <CardTitle>Pages found on {competitorName}</CardTitle>
        <CardDescription>Pick what to watch and how often. You can change this any time.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {discovered.length === 0 && <p className="text-sm text-[var(--color-muted-foreground)]">No pages discovered automatically. You can add URLs manually from the competitor page.</p>}
        <div className="flex max-h-64 flex-col gap-1 overflow-y-auto">
          {discovered.map((p) => (
            <label key={p.url} className={`flex items-center gap-2 rounded-md border p-2 text-sm ${p.alreadyMonitored || !p.allowed ? "opacity-50" : "cursor-pointer hover:bg-[var(--color-muted)]"}`}>
              <input
                type="checkbox"
                disabled={p.alreadyMonitored || !p.allowed}
                checked={selected.has(p.url)}
                onChange={(e) => {
                  const next = new Set(selected);
                  if (e.target.checked) next.add(p.url); else next.delete(p.url);
                  setSelected(next);
                }}
              />
              <span className="min-w-0 flex-1 truncate">{p.url}</span>
              <span className="text-xs capitalize text-[var(--color-muted-foreground)]">
                {p.alreadyMonitored ? "monitored" : !p.allowed ? "blocked by robots.txt" : p.category.replace("_", " ")}
              </span>
            </label>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm">
          Check
          <select className="h-9 rounded-md border bg-[var(--color-card)] px-2 text-sm" value={frequency} onChange={(e) => setFrequency(e.target.value)}>
            <option value="hourly">hourly</option>
            <option value="every_6_hours">every 6 hours</option>
            <option value="every_12_hours">every 12 hours</option>
            <option value="daily">daily (recommended)</option>
            <option value="weekly">weekly</option>
          </select>
        </label>
        <Button disabled={busy || selected.size === 0} onClick={() => run(async () => {
          await api(`/api/competitors/${competitorId}/pages/bulk`, "POST", { urls: [...selected], frequency });
          setCaptureState({ total: selected.size, done: 0 });
          setStep(4);
          startPolling(competitorId);
        })}>Monitor {selected.size} page{selected.size === 1 ? "" : "s"}</Button>
      </CardContent>
    </Card>,
    <Card key="s4">
      <CardHeader><CardTitle>Capturing first snapshots</CardTitle><CardDescription>Real captures, running now. This usually takes a few seconds per page.</CardDescription></CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="h-2 overflow-hidden rounded-full bg-[var(--color-muted)]">
          <div className="h-full bg-[var(--color-accent)] transition-all" style={{ width: `${captureState.total ? (captureState.done / captureState.total) * 100 : 0}%` }} />
        </div>
        <p className="text-sm text-[var(--color-muted-foreground)]">{captureState.done} of {captureState.total} captured</p>
        {captureState.done >= captureState.total && captureState.total > 0 && <Button onClick={() => setStep(5)}>Continue</Button>}
        <Button variant="ghost" onClick={() => setStep(5)}>Skip</Button>
      </CardContent>
    </Card>,
    <Card key="s5">
      <CardHeader><CardTitle>You&apos;re monitoring</CardTitle><CardDescription>{competitorName} is being watched. Every change from now on is recorded - open the Time Machine any time.</CardDescription></CardHeader>
      <CardContent>
        <Button onClick={() => router.push("/dashboard")}>Open dashboard</Button>
      </CardContent>
    </Card>,
  ];

  return (
    <div className="flex flex-col gap-6 py-10">
      <ol className="flex flex-wrap gap-2 text-xs">
        {STEPS.map((label, i) => (
          <li key={label} className={`rounded-full border px-2.5 py-1 ${i === step ? "border-[var(--color-accent)] text-foreground" : "text-[var(--color-muted-foreground)] opacity-60"}`}>
            {i + 1}. {label}
          </li>
        ))}
      </ol>
      {error && <p className="text-sm text-[var(--color-destructive)]">{error}</p>}
      {steps[step]}
    </div>
  );
}
