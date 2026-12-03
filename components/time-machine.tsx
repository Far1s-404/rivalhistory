"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface SnapshotRow {
  id: string;
  capturedAt: string;
  httpStatus: number | null;
  method: string;
  title: string | null;
  wordCount: number | null;
}

interface Change {
  changeType: string;
  category: string;
  importanceScore: number;
  confidenceScore: number;
  summary: string;
  previousValue: string | null;
  newValue: string | null;
}

const categoryColor: Record<string, string> = {
  pricing: "text-[var(--color-destructive)]",
  headline: "text-[var(--color-warning)]",
  feature: "text-[var(--color-accent)]",
  cta: "text-[var(--color-accent)]",
  metadata: "text-[var(--color-muted-foreground)]",
};


function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image load failed"));
    img.src = src;
  });
}

function VisualDiff({ urlA, urlB }: { urlA: string; urlB: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [changedPct, setChangedPct] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setState("loading");
    (async () => {
      try {
        const [imgA, imgB] = await Promise.all([loadImage(urlA), loadImage(urlB)]);
        const w = 640;
        const hA = Math.round((imgA.naturalHeight / imgA.naturalWidth) * w);
        const hB = Math.round((imgB.naturalHeight / imgB.naturalWidth) * w);
        const h = Math.min(hA, hB);
        const cA = document.createElement("canvas");
        const cB = document.createElement("canvas");
        cA.width = cB.width = w;
        cA.height = cB.height = h;
        const xa = cA.getContext("2d")!;
        const xb = cB.getContext("2d")!;
        xa.drawImage(imgA, 0, 0, w, hA);
        xb.drawImage(imgB, 0, 0, w, hB);
        const da = xa.getImageData(0, 0, w, h).data;
        const db = xb.getImageData(0, 0, w, h).data;
        const out = xb.createImageData(w, h);
        let changed = 0;
        const THRESH = 28;
        const CELL = 16;
        const cols = Math.ceil(w / CELL);
        const rows = Math.ceil(h / CELL);
        const cellChanged = new Uint32Array(cols * rows);
        const cellTotal = new Uint32Array(cols * rows);
        for (let i = 0; i < da.length; i += 4) {
          const px = (i / 4) % w;
          const py = Math.floor(i / 4 / w);
          const diff = Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]);
          const cell = Math.floor(py / CELL) * cols + Math.floor(px / CELL);
          cellTotal[cell]++;
          if (diff > THRESH * 3) {
            cellChanged[cell]++;
            changed++;
          }
          // B stays legible underneath, only slightly dimmed
          out.data[i] = db[i] * 0.75; out.data[i + 1] = db[i + 1] * 0.75; out.data[i + 2] = db[i + 2] * 0.75; out.data[i + 3] = 255;
        }
        if (cancelled) return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d")!;
        ctx.putImageData(out, 0, 0);
        // Block-level boxes: merge horizontally adjacent changed cells per row
        // into clean rectangles so a changed line reads as a red box, not a smear.
        for (let r = 0; r < rows; r++) {
          let runStart = -1;
          for (let c = 0; c <= cols; c++) {
            const hot = c < cols && cellTotal[r * cols + c] > 0 && cellChanged[r * cols + c] / cellTotal[r * cols + c] > 0.12;
            if (hot && runStart < 0) runStart = c;
            if (!hot && runStart >= 0) {
              const x0 = runStart * CELL;
              const w0 = (c - runStart) * CELL;
              ctx.fillStyle = "rgba(239, 68, 68, 0.14)";
              ctx.strokeStyle = "rgba(239, 68, 68, 0.9)";
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.roundRect(x0 - 3, r * CELL - 3, w0 + 6, CELL + 6, 4);
              ctx.fill();
              ctx.stroke();
              runStart = -1;
            }
          }
        }
        setChangedPct((changed / (w * h)) * 100);
        setState("ready");
      } catch {
        if (!cancelled) setState("error");
      }
    })();
    return () => { cancelled = true; };
  }, [urlA, urlB]);

  return (
    <div>
      {state === "loading" && <p className="p-6 text-center text-xs text-[var(--color-muted-foreground)]">Computing pixel diff...</p>}
      {state === "error" && <p className="p-6 text-center text-xs text-[var(--color-muted-foreground)]">Could not compute the visual diff for these captures.</p>}
      <canvas ref={canvasRef} className={`w-full rounded-md border ${state === "ready" ? "" : "hidden"}`} />
      {state === "ready" && changedPct !== null && (
        <p className="mt-1 text-xs text-[var(--color-muted-foreground)]">
          {changedPct < 0.05 ? "Virtually identical" : `~${changedPct < 1 ? changedPct.toFixed(2) : Math.round(changedPct)}% of pixels changed`} - red boxes mark regions that differ. Layout shifts make regions light up even for small text edits.
        </p>
      )}
    </div>
  );
}

export function TimeMachine({
  competitors,
  pages,
}: {
  competitors: { id: string; name: string }[];
  pages: { id: string; competitorId: string; url: string }[];
}) {
  const [competitorId, setCompetitorId] = useState(competitors[0]?.id ?? "");
  const pageOptions = useMemo(() => pages.filter((p) => p.competitorId === competitorId), [pages, competitorId]);
  const [pageId, setPageId] = useState("");
  const [snapshots, setSnapshots] = useState<SnapshotRow[]>([]);
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [result, setResult] = useState<{ changes: Change[]; assets: { snapshotId: string; kind: string }[]; note: string } | null>(null);
  const [shotView, setShotView] = useState<"side" | "diff">("side");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setPageId(pageOptions[0]?.id ?? "");
  }, [pageOptions]);

  useEffect(() => {
    if (!pageId) { setSnapshots([]); return; }
    fetch(`/api/snapshots?pageId=${pageId}`)
      .then((r) => r.json())
      .then((d) => {
        setSnapshots(d.snapshots ?? []);
        const list: SnapshotRow[] = d.snapshots ?? [];
        setB(list[0]?.id ?? "");
        setA(list[1]?.id ?? list[0]?.id ?? "");
      });
  }, [pageId]);

  async function compare() {
    if (!a || !b) return;
    setLoading(true);
    const res = await fetch(`/api/compare?a=${a}&b=${b}`);
    setResult(res.ok ? await res.json() : { changes: [], assets: [], note: "Could not compare." });
    setLoading(false);
  }

  function hasShot(snapId: string) {
    return result?.assets.some((x) => x.snapshotId === snapId && x.kind === "screenshot_desktop");
  }

  if (competitors.length === 0) {
    return (
      <Card className="p-8 text-center text-sm text-[var(--color-muted-foreground)]">
        Add a competitor and monitor a page first - the Time Machine fills up as snapshots are captured.
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <select className="h-9 rounded-md border bg-[var(--color-card)] px-2 text-sm" value={competitorId} onChange={(e) => setCompetitorId(e.target.value)}>
          {competitors.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select className="h-9 max-w-md rounded-md border bg-[var(--color-card)] px-2 text-sm" value={pageId} onChange={(e) => setPageId(e.target.value)}>
          {pageOptions.map((p) => <option key={p.id} value={p.id}>{p.url}</option>)}
        </select>
      </div>

      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <Card>
          <CardHeader><CardTitle>Timeline ({snapshots.length})</CardTitle></CardHeader>
          <CardContent className="flex max-h-[480px] flex-col gap-1 overflow-y-auto">
            {snapshots.length === 0 && <p className="text-xs text-[var(--color-muted-foreground)]">No snapshots yet for this page.</p>}
            {snapshots.map((s) => {
              const isA = s.id === a, isB = s.id === b;
              return (
                <div key={s.id} className={`rounded-md border p-2 text-xs ${isA || isB ? "border-[var(--color-accent)]" : ""}`}>
                  <p className="font-medium tabular-nums">{new Date(s.capturedAt).toLocaleString()}</p>
                  <p className="text-[var(--color-muted-foreground)]">{s.method} · {s.httpStatus} · {s.wordCount} words</p>
                  <div className="mt-1 flex gap-1">
                    <Button size="sm" variant={isA ? "default" : "outline"} className="h-6 px-2 text-[10px]" onClick={() => setA(s.id)}>A (older)</Button>
                    <Button size="sm" variant={isB ? "default" : "outline"} className="h-6 px-2 text-[10px]" onClick={() => setB(s.id)}>B (newer)</Button>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <Button onClick={compare} disabled={!a || !b || a === b || loading}>
              {loading ? "Comparing..." : "Compare A → B"}
            </Button>
            {a === b && <p className="text-xs text-[var(--color-muted-foreground)]">Pick two different captures.</p>}
            {result && <p className="text-xs text-[var(--color-muted-foreground)]">{result.note}</p>}
          </div>

          {result && (
            <>
              {(hasShot(a) || hasShot(b)) && (
                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle>Screenshots</CardTitle>
                      {hasShot(a) && hasShot(b) && (
                        <div className="flex gap-1">
                          <Button size="sm" variant={shotView === "side" ? "default" : "outline"} className="h-6 px-2 text-[10px]" onClick={() => setShotView("side")}>Side by side</Button>
                          <Button size="sm" variant={shotView === "diff" ? "default" : "outline"} className="h-6 px-2 text-[10px]" onClick={() => setShotView("diff")}>Visual diff</Button>
                        </div>
                      )}
                    </div>
                  </CardHeader>
                  {shotView === "diff" && hasShot(a) && hasShot(b) ? (
                    <CardContent>
                      <VisualDiff urlA={`/api/snapshots/${a}/asset?kind=screenshot_desktop`} urlB={`/api/snapshots/${b}/asset?kind=screenshot_desktop`} />
                    </CardContent>
                  ) : (
                  <CardContent className="grid gap-3 sm:grid-cols-2">
                    {[a, b].map((sid, i) => (
                      <div key={sid}>
                        <p className="mb-1 text-xs text-[var(--color-muted-foreground)]">{i === 0 ? "A (older)" : "B (newer)"}</p>
                        {hasShot(sid) ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={`/api/snapshots/${sid}/asset?kind=screenshot_desktop`} alt={`Snapshot ${i === 0 ? "A" : "B"}`} className="w-full rounded-md border" />
                        ) : (
                          <p className="rounded-md border p-6 text-center text-xs text-[var(--color-muted-foreground)]">
                            No screenshot stored for this capture.
                          </p>
                        )}
                      </div>
                    ))}
                  </CardContent>
                  )}
                </Card>
              )}
              <Card>
                <CardHeader><CardTitle>{result.changes.length} change{result.changes.length === 1 ? "" : "s"}</CardTitle></CardHeader>
                <CardContent className="flex flex-col gap-2">
                  {result.changes.length === 0 && (
                    <p className="text-sm text-[var(--color-muted-foreground)]">No meaningful differences between these captures.</p>
                  )}
                  {result.changes.map((c, i) => (
                    <div key={i} className="rounded-md border p-3 text-sm">
                      <div className="flex items-center gap-2">
                        <span className={`text-xs font-medium capitalize ${categoryColor[c.category] ?? ""}`}>{c.category.replace("_", " ")}</span>
                        <span className="text-xs text-[var(--color-muted-foreground)]">{c.changeType} · importance {Math.round(c.importanceScore)}</span>
                      </div>
                      <p className="mt-1">{c.summary}</p>
                      {(c.previousValue || c.newValue) && (
                        <div className="mt-2 grid gap-1 text-xs">
                          {c.previousValue && <p className="rounded bg-[var(--color-destructive)]/10 p-2 line-through">{c.previousValue.slice(0, 300)}</p>}
                          {c.newValue && <p className="rounded bg-[var(--color-success)]/10 p-2">{c.newValue.slice(0, 300)}</p>}
                        </div>
                      )}
                    </div>
                  ))}
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
