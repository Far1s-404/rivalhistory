export default function UseCasesPage() {
  const cases = [
    ["SaaS founders", "Know the day a competitor changes pricing, launches a feature or repositions - with the before and after on record."],
    ["Product marketers", "Track messaging and positioning shifts across your whole competitive set, and build battlecards on evidence, not memory."],
    ["Agencies", "Monitor every client's competitive landscape from one workspace and deliver white-label intelligence reports."],
    ["E-commerce", "Watch rival stores' product pages, pricing and promotions."],
    ["Investors & researchers", "Follow how companies in a market evolve over time: launches, hiring pages, expansion signals."],
  ];
  return (
    <div>
      <h1 className="text-3xl font-semibold tracking-tight">Use cases</h1>
      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        {cases.map(([t, b]) => (
          <div key={t} className="rounded-lg border p-5">
            <h2 className="text-sm font-medium">{t}</h2>
            <p className="mt-2 text-sm text-[var(--color-muted-foreground)]">{b}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
