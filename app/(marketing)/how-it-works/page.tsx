export default function HowItWorksPage() {
  const steps = [
    ["Add your competitors", "Enter their websites. RivalHistory fetches names, descriptions and logos automatically, then discovers their important public pages."],
    ["We capture, on schedule", "Each monitored page is revisited on the schedule you set - from hourly to weekly. Every version is stored: screenshots, text, structure, metadata."],
    ["Changes are detected", "New captures are compared with the historical record. Meaningful changes are classified (pricing, messaging, features, design) and scored by importance."],
    ["You get the intelligence", "Alerts, digests, the Time Machine for any-to-any date comparison, and reports you can share."],
  ];
  return (
    <div>
      <h1 className="text-3xl font-semibold tracking-tight">How it works</h1>
      <ol className="mt-10 flex flex-col gap-6">
        {steps.map(([t, b], i) => (
          <li key={t} className="flex gap-4">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border text-sm font-medium">{i + 1}</span>
            <div>
              <h2 className="text-sm font-medium">{t}</h2>
              <p className="mt-1 text-sm text-[var(--color-muted-foreground)]">{b}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
