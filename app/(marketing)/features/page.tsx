export default function FeaturesPage() {
  const features = [
    ["Competitor monitoring", "Track any public page on any competitor's site, on your schedule: hourly to weekly. Static pages use fast HTTP capture; JavaScript-heavy sites get full headless-browser rendering."],
    ["Time Machine", "Every capture is kept. Pick any two dates and compare side by side: screenshots, text changes, pricing moves, messaging shifts."],
    ["Change detection", "Added, removed and modified text, headlines, pricing, CTAs and navigation - classified, scored by importance, and linked to evidence. Noise like timestamps, cookie banners and rotating content is filtered out."],
    ["Pricing intelligence", "Automatic pricing page detection, plan extraction, currency and interval normalization, historical pricing charts and increase/decrease alerts. (Phase 2)"],
    ["AI analysis", "Meaningful changes get evidence-backed explanations: what changed, why it may matter, opportunities and threats. Facts and interpretation are always separated. (Phase 2)"],
    ["Reports & alerts", "In-app and email notifications, daily digests, weekly intelligence reports, Slack and webhooks. White-label reports for agencies. (Phases 2-3)"],
  ];
  return (
    <div>
      <h1 className="text-3xl font-semibold tracking-tight">Features</h1>
      <p className="mt-2 max-w-2xl text-[var(--color-muted-foreground)]">Everything is built on one idea: a reliable historical record of your competitors.</p>
      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        {features.map(([t, b]) => (
          <div key={t} className="rounded-lg border p-5">
            <h2 className="text-sm font-medium">{t}</h2>
            <p className="mt-2 text-sm text-[var(--color-muted-foreground)]">{b}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
