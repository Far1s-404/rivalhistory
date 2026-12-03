"use client";

export function ExportButtons({ reportId }: { reportId: string }) {
  return (
    <div className="no-print flex items-center gap-2">
      <a
        href={`/api/reports/${reportId}/csv`}
        className="rounded-md border border-[var(--color-border)] px-3 py-1.5 text-xs text-[var(--color-muted-foreground)] transition hover:text-foreground"
      >
        Download CSV
      </a>
      <button
        type="button"
        onClick={() => window.print()}
        className="rounded-md border border-[var(--color-border)] px-3 py-1.5 text-xs text-[var(--color-muted-foreground)] transition hover:text-foreground"
      >
        Print / save as PDF
      </button>
    </div>
  );
}
