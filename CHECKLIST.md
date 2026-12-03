# RivalHistory build checklist

Legend: [x] done+tested, [~] built not tested, [ ] not built

## Phase 0 - Foundations
- [x] 1. Architecture + API contracts (docs/architecture.md, docs/api.md)
- [x] 2. Scaffold: Next.js 16 App Router, TS, Tailwind v4, Geist, dark theme, CVA components
- [x] 3. Full DB schema + migrations (35 tables, all spec tables incl. billing/AI/audit)
- [x] 4. Queue: DB-backed w/ locking, retries+backoff, dead state; BullMQ/Redis path for prod
- [x] 5. Storage: content-addressed local disk + S3 SigV4 implementation (S3 untested)
- [x] 6. Design tokens (light+dark), base UI components
- [~] 7. Env template, Dockerfile, docker-compose (app+pg+redis), GitHub Actions CI written - image build not yet run (no Docker in build env)

## Phase 1 - MVP
- [x] 8. Auth: email+password, sessions, reset/verify hooks (honest unavailable state w/o SMTP)
- [x] 9. Workspace auto-create + membership; invitations (link + SMTP-when-configured), accept flow, roles RBAC (owner/admin manage), team page - invite loop verified live
- [x] 10. Competitor CRUD + edit/archive/delete UI; archived excluded from scheduler + crawl handler
- [x] 11. Auto metadata fetch (name/desc/favicon) - verified live vs example.com
- [x] 12. Manual URL add, frequency, pause/resume, crawl-now - UI live on competitor detail page
- [x] 13. HTTP fetcher + extraction (title/meta/headings/links/text/normalized DOM) - tested
- [x] 14. Playwright desktop+mobile screenshots - tested live (2.9s/page, desktop+mobile JPEGs; cloud-metadata endpoint navigation blocked)
- [x] 15. Scheduler: intervals, priorities, per-domain rate limit, due-page scanner
- [x] 16. Retries w/ exponential backoff, timeouts, attempts table, health fields
- [x] 17. Content hashing + duplicate prevention + gzip compression - tested
- [x] 18. robots.txt respect - built, unit-tested parser path
- [x] 19. SSRF suite - 8 unit tests (protocols, ports, creds, IPv4/6 private ranges, redirects)
- [x] 20. Text diff engine w/ classification - tested
- [x] 21. Structural diff (nav links) - tested
- [x] 22. False-positive filters (volatile lines, cookie banners, churn confidence) - tested
- [x] 23. Change records: category/importance/confidence/prev/new/evidence
- [x] 24. User ignore rules: API + crawl wiring + UI on page rows; E2E proves ignored regions stop diffing
- [x] 25. Time Machine v1: timeline w/ A/B picker, side-by-side screenshots, change panel w/ prev/new highlighting, capture-date note - compare API + tenant isolation tested live
- [x] 26. Dashboard overview w/ real stats + activity feed + health
- [x] 27. App shell: collapsible sidebar, top nav, quick-add, command palette (Ctrl/Cmd+K) w/ live search
- [x] 28. Onboarding flow: 7 steps (workspace->company->competitor->discover->capture progress->done) + dashboard banner
- [x] 29. Marketing: home, features, how-it-works, pricing, use-cases, faq, blog, contact, privacy, terms, demo
- [x] 30. Notifications: inbox + mark-all-read + per-user preferences (in-app on/off + min importance; email instant/daily/weekly/off); instant emails at detection, digest worker hourly (honest no-SMTP state); E2E covers opt-out + digest no-SMTP
- [x] 31. Tests: 35 green (unit + API + E2E controlled test sites: pricing change, volatile, cookie, ignore rules, failure, redirect, screenshots, SSRF)

## Phase 2-4 - DONE (Dec 3)
- [x] AI intelligence layer (inc 16) + research assistant with citations (inc 17)
- [x] Structured pricing extraction (inc 14) + Products & Pricing: Catalog / Compare / Changes tabs, honest unavailable states (inc 18-21)
- [x] Reports: 7/30/90-day on demand + weekly auto + CSV export (inc 19)
- [x] Market Radar (inc 20)
- [x] First-run rebuild: quick-add -> auto-discovery -> auto-watch -> first capture -> lands on products screen, 3-min honest fallback (inc 22-24)
- [x] Nav regrouping: one destination per concept, "coming later" lines instead of dead items (inc 21)
- [x] Admin area gated by ADMIN_EMAILS: overview/users/workspaces/jobs, honest unbuilt footer (inc 25)
- [x] Billing: plan_definitions as changeable config (Free/Starter/Growth/Agency, 14-day Growth trial), auto-seeded by migrate; billing page reads shared layer (inc 26)
- [x] Docs: docs/architecture.md + docs/api.md (inc 27)
- Remaining, environment-blocked (not code): Docker image build (no Docker in build env), S3 path (no S3 available), live payment provider (needs Paddle account - research done, Paddle fits an Egyptian individual), production deploy (needs hosting + domain).

Increment 4 (Dec 3 ~6:45 EET): activity feed page (real change records), notifications inbox + mark-all-read API, billing page with live plan/limit data + honest "no payment provider" state, settings page, honest Planned states for pricing/radar/assistant/reports/integrations/team. Build clean, tests green.

Increment 2 (Dec 3 ~6:40 EET): competitor detail page + page controls (add/pause/resume/frequency/check-now), snapshot list API, compare API, Time Machine UI. Verified live: compare returns classified changes ($29->$49 pricing + headline), tenant isolation holds (other workspace gets 404), 26/26 tests, build clean.

## Verified end-to-end (live run, Dec 3)
Register -> workspace auto-create -> add competitor (metadata auto-fetched) ->
add page -> queued -> worker crawled real https://example.com -> snapshot + assets
stored (gzip HTML), dedup active, dashboard stats real. 26/26 unit tests, build clean.

## Known issues found Dec 3 8:02am (patch 1, fix in next increment)
1. FIXED (commit aebe2c2): pricing in styled divs/spans was invisible to extraction; direct-text lines fix + regression test tests/pricing-markup.test.ts.
2. FIXED: Time Machine had no screenshots on plain-HTML pages because screenshots were only taken on the browser/JS path - now every successful capture screenshots desktop+mobile (e2e regression test). Diagnosis corrected: it was never an IP-override issue. Also closed a real SSRF gap: the browser route guard never checked resolved IP ranges; it now uses assertPublicHost (regression test tests/browser-ssrf.test.ts).
3. FIXED: Next dev-tools badge overlapped sidebar Sign out - devIndicators disabled.
3. tm demo script: scripts/tmp-tm-shot.ts (keep out of zips).
4. DONE: ignore-rules UI (inc 7), command palette Ctrl/Cmd+K (inc 8), competitor edit/archive/delete UI + archived competitors excluded from crawling (inc 9). All live-verified.
5. DONE (inc 13): visual diff view. (inc 14): structured pricing extraction (no-AI heuristics, EGP support) wired into crawl; Pricing Intelligence page now real with per-plan prices, change markers, history counts; e2e proves $29->$39 history.
6. DONE (inc 15): visual diff reworked to block-level red boxes over legible capture (parent rejected pixel smear). Verified live.
7. DONE (inc 16): AI intelligence layer (spec E). OpenAI-compatible client, Groq preset (AI_PROVIDER=groq + AI_API_KEY only). Change analysis with untrusted-data injection guard, observed-facts vs interpretation split, activity-feed insight UI + on-demand Analyze button, worker auto-analysis for importance>=40, honest unconfigured state. Verified live end-to-end with a mock provider (register -> crawl $29 -> crawl $39 -> insight rendered). Verified live end-to-end with the mock provider through the real UI.
8. DONE (inc 17): AI research assistant (spec F). Grounded Q&A over the workspace's captured competitors/pages/changes/pricing-plans; answers must cite context entries ([CO/PG/CH/PL] tags) which render as clickable citation chips; conversation history persisted; honest unconfigured state; foreign-workspace conversation access rejected. Verified live with mock provider.
