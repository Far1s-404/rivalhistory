export default function FaqPage() {
  const faqs = [
    ["Is this legal?", "RivalHistory captures publicly accessible pages only, respects robots.txt and rate limits, and never bypasses CAPTCHAs, logins or access controls."],
    ["How far back does history go?", "History starts the day you add a page - we never fabricate the past. Where legally and technically permitted, importing from public web archives is planned."],
    ["Do you mark what the AI says vs what was observed?", "Yes. Observed facts and AI interpretation are always shown separately, and every AI insight links to the snapshots it is based on."],
    ["Can I ignore parts of a page?", "Yes. Cookie banners, timestamps and rotating content are filtered automatically, and you can ignore specific elements yourself."],
    ["What happens when a page can't be captured?", "The page shows an error state with the reason, retries with backoff, and your dashboard health indicator reflects it. Nothing is silently dropped."],
  ];
  return (
    <div>
      <h1 className="text-3xl font-semibold tracking-tight">FAQ</h1>
      <div className="mt-10 flex flex-col gap-6">
        {faqs.map(([q, a]) => (
          <div key={q}>
            <h2 className="text-sm font-medium">{q}</h2>
            <p className="mt-1 text-sm text-[var(--color-muted-foreground)]">{a}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
