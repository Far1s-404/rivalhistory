# API contracts

All routes live under `/api`. Every route except `/api/auth/*` requires a
signed-in session (Better Auth cookie) and is scoped to the caller's current
workspace. Errors are JSON: `{ "error": "message" }` with a 4xx/5xx status.
Validation uses zod; invalid bodies return 400.

Roles: viewer < member < admin < owner. Write routes require member+;
invitations and member management require admin+; owner-only actions are
noted per route.

## Auth

- `ALL /api/auth/[...all]` - Better Auth handler (sign up, sign in, sign out,
  session). Managed by the library, not custom code.

## Competitors

- `GET /api/competitors` → `{ competitors: Competitor[] }` for the workspace,
  newest first. Each includes `id, name, url, domain, importance, status,
  createdAt`.
- `POST /api/competitors` body `{ url, name?, importance? }` → creates one
  competitor. `url` must be a valid http(s) URL; `importance` is
  `low|medium|high|critical` (default `medium`).
- `POST /api/competitors/quick-add` body `{ url }` → the first-run path:
  creates the competitor, runs page discovery, auto-watches the sensible
  pages, enqueues first captures, and returns the competitor plus the pages
  it chose. Duplicate URL returns the existing competitor.
- `PATCH /api/competitors/[id]` body `{ name?, importance?, notes?, tags?,
  industry?, archive? }` → updates fields; `archive: true` excludes the
  competitor from scheduling and digests. `DELETE` removes the competitor
  and all of its pages, versions and changes (owner/admin; audited).
- `GET /api/competitors/[id]/status` → lightweight first-run polling:
  per-page capture progress and product count.
- `POST /api/competitors/[id]/discover` → re-runs discovery and returns
  suggested pages with a `watched` flag; does not change watches by itself.

## Pages we watch

- `GET /api/competitors/[id]/pages` → `{ pages: MonitoredPage[] }` with
  `id, url, category, frequency, status, lastCapturedAt, nextCaptureAt`.
- `POST /api/competitors/[id]/pages` body `{ url, category?, frequency? }` →
  adds a page (201). The URL is normalized; adding the same normalized URL
  returns the existing row.
- `POST /api/competitors/[id]/pages/bulk` body `{ urls: string[] }` → used by
  discovery acceptance; adds many, skips duplicates.
- `PATCH /api/pages/[id]` body `{ frequency?, status?, crawlNow? }` →
  frequency is `hourly|every_6_hours|every_12_hours|daily|weekly`; status
  `active|paused`; `crawlNow: true` enqueues an immediate capture. `DELETE`
  stops watching and removes future scheduling (history is kept).
- `GET|POST|DELETE /api/pages/[id]/ignore-rules` → read, add and remove
  ignore rules (`{ rules: IgnoreRule[] }`, CSS selectors and/or regexes).
  Ignored regions are excluded from change detection on the next capture.

## Versions (Time Machine)

- `GET /api/snapshots?pageId=<id>` → `{ snapshots: PageVersion[] }` newest
  first: `id, capturedAt, contentHash, changeKind, screenshotDesktopAssetId,
  screenshotMobileAssetId`.
- `GET /api/snapshots/[id]` → one version with extracted text.
- `GET /api/snapshots/[id]/asset?kind=desktop|mobile` → streams the
  screenshot image.
- `GET /api/compare?a=<versionId>&b=<versionId>` → both versions plus the
  `change_event` between them when one exists: before/after excerpts,
  significance, and AI analysis when present.

## Changes

- `POST /api/changes/[id]/analyze` → on-demand AI analysis of one change.
  503 with an honest body when no AI provider is configured.

## Products & pricing

- `GET /api/products?competitorId=<id>` (optional filter) → the catalog:
  every product/plan found with `name, priceMonthly, currency, interval,
  features[], sourceUrl, firstSeenAt, lastSeenAt, status (current|removed)`.
- `GET /api/products/compare` → the cross-competitor comparison table:
  competitors as columns, matched product rows, cells carry price or an
  explicit unavailable reason.
- `GET /api/products/changes?competitorId=<id>` → the change feed:
  `added|removed|price_up|price_down|features_changed|trial_changed` with
  before/after price, currency and date.

## Reports

- `GET /api/reports` → `{ reports: Report[] }` (7/30/90-day and weekly
  auto-reports) with generation status.
- `POST /api/reports` body `{ periodDays: 7|30|90 }` → generates from
  recorded facts now; includes an AI summary only when a key is configured.
- `GET /api/reports/[id]/csv` → the report as a CSV download.

## AI assistant

- `POST /api/assistant/chat` body `{ message, conversationId? }` →
  `{ conversationId, answer, messageId, citations: [{ kind, id, label }] }`. Answers are grounded in captured data only; citations
  link to the exact capture. 503 honestly when unconfigured.

## Notifications

- `GET /api/notifications` → `{ notifications: Notification[] }` newest
  first. `PATCH` marks all as read.
- `GET|PUT /api/notifications/preferences` → per-channel toggles (instant
  email, daily digest, weekly digest) and significance threshold.

## Workspace & team

- `PATCH /api/workspace` → rename the workspace (admin+).
- `GET /api/workspace/members` → members with roles.
- `PATCH|DELETE /api/workspace/members` → change role / remove member
  (admin+, audited; owners cannot be removed).
- `GET|POST|DELETE /api/workspace/invitations` → list, create
  (`{ email, role? }`, returns an accept link and `emailed: true|false`
  depending on SMTP), revoke. Response includes `emailConfigured` so the UI
  can say honestly whether email went out.
- `POST /api/invitations/accept` body `{ token }` → adds the signed-in user
  to the inviting workspace.

## Search

- `GET /api/search?q=<text>` → `{ competitors, pages }` matching name or
  URL, for the command palette.
