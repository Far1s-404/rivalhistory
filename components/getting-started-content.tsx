/** One short guide, used by the Getting started page and the "?" panel.
 * Plain instructions that match what the app does today. */
const steps: { title: string; body: string }[] = [
  {
    title: "1. Paste a competitor",
    body: "On Overview, type their website (competitor.com is enough) and press Watch this competitor. We find the pages worth watching, such as pricing, products, features and the homepage, and start watching them. To add more, open the competitor, press Discover pages, then tick the ones you want and press Watch selected (or Watch first 10 products).",
  },
  {
    title: "2. While it captures",
    body: "The first capture of each page takes a minute or two. You will see how many pages are done. As soon as we find a product with a price, you land on Products & Pricing. If a site blocks automated visits, we tell you which page and why.",
  },
  {
    title: "3. Catalog, Compare, Changes",
    body: "Products & Pricing has three tabs. Catalog lists every product or plan we found with its price and the page it came from. Compare puts all your competitors side by side. Changes lists what happened: product added, product removed, price up or down, with the date. Prices that are not readable as text show as unavailable.",
  },
  {
    title: "4. Check now, and why nothing new appears",
    body: "Each page is checked on a schedule (daily by default). To check one right away, open the competitor and press Check now on that page. If the page has not changed since the last capture, nothing new is recorded and nothing shows up in Changes. That is correct, not broken.",
  },
  {
    title: "5. Time Machine: compare two versions",
    body: "Every capture is kept as a version. In Time Machine pick a competitor and a page, press A (older) on one version and B (newer) on another, then Compare A → B. You see both screenshots and what changed between them.",
  },
  {
    title: "6. Reports and Market Radar",
    body: "Reports (under Intelligence) summarizes what changed over 7, 30 or 90 days; press Generate to make one now. A weekly report is made automatically. Market Radar shows what is moving across all your competitors. The AI Assistant answers questions from your captured data, and needs an AI key to be set up first.",
  },
];

export function GettingStartedContent({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="rounded-md border border-[var(--color-accent)] px-3 py-2 text-sm">
        RivalHistory only reports what it actually saw. If a price, product or change is not on a captured page, it is not made up.
      </p>
      <ol className="flex flex-col gap-3">
        {steps.map((s) => (
          <li key={s.title}>
            <p className="text-sm font-medium">{s.title}</p>
            <p className={`mt-0.5 text-sm text-[var(--color-muted-foreground)] ${compact ? "leading-snug" : ""}`}>{s.body}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
