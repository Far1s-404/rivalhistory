export function DemoBadge({ show = true }: { show?: boolean }) {
  if (!show) return null;
  return (
    <span title="Fictional demo data loaded with Load demo data. Not a real competitor." className="ml-1.5 inline-flex items-center rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-px align-middle text-[10px] font-medium uppercase tracking-wide text-amber-400">
      Demo
    </span>
  );
}

export const demoSql = (metadata: unknown) => (metadata as { demo?: string } | null)?.demo === "1";
