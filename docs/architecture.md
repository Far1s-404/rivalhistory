# Architecture

RivalHistory is a Next.js 16 app (App Router, TypeScript strict) that watches
competitor websites, keeps every captured version, detects what changed, and
turns those changes into products-and-pricing intelligence, reports, and an
AI assistant you can ask questions against.

## Big pieces

```
Browser ──> Next.js server (app/) ──> PostgreSQL (db/)
                │                         ▲
                │ enqueues jobs           │ reads results
                ▼                         │
           Job queue (lib/queue.ts) ──> Worker (worker/)
                │                         │
                │                    Playwright Chromium
                │                    Storage driver (lib/storage.ts)
                ▼
           AI layer (lib/ai/) - OpenAI-compatible, off until configured
```

- **Web app (`app/`)**: dashboard UI (React Server Components + Tailwind v4
  design tokens) and JSON API (`app/api/`). Auth is Better Auth
  (email + password, session cookies).
- **Database (`db/`)**: Drizzle ORM. Locally an embedded PostgreSQL (PGlite,
  files in `.data/pg`); in production a managed Postgres via `DATABASE_URL`.
  Migrations in `db/migrations/`, applied by `scripts/migrate.ts`, which also
  seeds the plan catalog (product config, idempotent).
- **Job queue (`lib/queue.ts`)**: two drivers behind one interface. With
  `REDIS_URL` set, BullMQ + Redis (production). Without it, a DB-backed queue
  polled by an in-process worker (local default, no services to install).
- **Worker (`worker/`)**: crawl scheduler, per-page capture jobs, digests,
  weekly report generation. Runs in-process with `npm run dev` locally; as a
  separate process (`npm run worker`) or replica in production.
- **Crawler (`lib/crawler/`)**: Playwright Chromium captures rendered HTML +
  desktop/mobile screenshots, extracts readable text and structured prices.
  Every navigation goes through the SSRF guard (`lib/ssrf.ts`): DNS-resolved
  IPs are checked against private/loopback/link-local ranges before the
  browser is allowed to go there.
- **Storage (`lib/storage.ts`)**: screenshot/artifact driver. Local disk
  (`.data/storage`) by default; S3-compatible in production via env.
- **AI layer (`lib/ai/`)**: OpenAI-compatible client, preset for Groq's free
  tier. Completely optional: every AI feature (change analysis, assistant,
  report summaries) shows an honest "not configured" state when the env keys
  are absent. Captured competitor content is treated as untrusted data in
  prompts (injection guard), and the assistant answers with citations that
  link back to the exact capture.

## Data model (core tables)

- `user`, `session`, `account` - Better Auth.
- `workspace`, `workspace_member`, `invitation` - multi-tenant boundary;
  every query is workspace-scoped. Roles: owner/admin/member/viewer.
- `competitor` - one per tracked company (URL, importance, status).
- `monitored_page` - a page we watch: URL, category (pricing/blog/...),
  frequency, ignore rules, status. Discovery suggests these automatically.
- `page_version` - one row per capture: content hash, extracted text,
  screenshot asset refs, captured_at.
- `change_event` - a detected difference between two versions, with
  before/after excerpts, significance, and optional AI analysis.
- `product` + `product_change` - the products & pricing catalog per
  competitor and its add/remove/price-change history.
- `report` - generated 7/30/90-day and weekly reports (facts + optional AI
  summary), exportable to CSV.
- `ai_insight`, `assistant_conversation`, `assistant_message` - AI layer
  state; assistant messages carry citation refs to captures.
- `job` - the DB-backed queue (also mirrors BullMQ state in production).
- `notification`, `notification_preference` - inbox, instant emails,
  daily/weekly digests.
- `plan_definition`, `subscription`, `usage_record`, `billing_event` -
  billing config and state. Plans are seeded config; no payment provider is
  connected yet.
- `audit_log` - who did what (auth, invites, competitor admin actions).

## Request flows

**Add a competitor (first run)**: `POST /api/competitors/quick-add` creates
the competitor, runs discovery (sitemap + common paths), auto-watches the
sensible pages, and enqueues a first capture of each. The dashboard shows
live progress and lands on the products screen; if captures are not done in
3 minutes it stops spinning and shows per-page honest status.

**Scheduled capture**: the scheduler tick finds due active pages, enqueues a
crawl job. The worker captures, stores screenshots, diffs against the
previous version, writes `change_event` rows, updates the product catalog
and `product_change` feed when pricing changed, and triggers instant
notifications for significant changes.

**Weekly report**: `worker/weekly-reports.ts` generates one report per active
workspace per week (idempotent) from recorded facts; the AI summary is added
only when a key is configured.

## Honesty rules baked in

- No fake integrations: billing says no provider is connected; AI features
  say not configured; admin says which analytics are not built.
- Pricing extraction never invents numbers: image-only or "contact us"
  pricing is reported as unavailable with the reason.
- Demo data exists only via `scripts/seed.ts`, refuses to run when
  `DATABASE_URL` is set, and is prefixed `[DEMO]`.

## Environments

| Concern | Local (default) | Production |
| --- | --- | --- |
| Database | PGlite in `.data/pg` | `DATABASE_URL` Postgres |
| Queue | DB-backed, in-process worker | BullMQ via `REDIS_URL` |
| Captures | Playwright Chromium (bundled) | Same, in the Docker image |
| Files | `.data/storage` | S3-compatible env |
| AI | Off unless env set | Same env (`AI_PROVIDER=groq` + key) |
| Email | Off unless SMTP set | `SMTP_*` env |
| Admin | `ADMIN_EMAILS` allowlist | Same |
