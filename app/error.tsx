"use client";

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto mt-24 max-w-md rounded-lg border border-border p-6 text-sm">
      <h1 className="text-base font-medium">Something went wrong</h1>
      <p className="mt-2 text-muted-foreground">{error.message || "Unexpected error."}</p>
      <button onClick={reset} className="mt-4 rounded-md border border-border px-3 py-1.5 hover:bg-muted">Try again</button>
    </div>
  );
}
