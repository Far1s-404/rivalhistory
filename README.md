# RivalHistory

The internet changes. We remember.

Competitive intelligence platform: monitors competitor websites, records historical
snapshots, detects meaningful changes, and turns them into evidence-backed intelligence.

## Local development (Windows)

Prerequisites: Node.js 22+ (Faris's laptop has Node 24). No Docker, no database install:
a real PostgreSQL runs embedded (PGlite) with data in `.data/pg`.

```powershell
cd D:\Projects\rivalhistory
copy .env.example .env         # first time only; nothing required for local dev
npm install                    # first time only
npm run db:migrate             # first time only (and after schema changes)
npm run dev                    # app + monitoring worker together
```

Open http://localhost:3000 - register, add a competitor, add pages. The worker
(runs inside the dev server locally) crawls them immediately, then on schedule.

Tests: `npm test` · Type check: `npm run typecheck`

## Production

Two ways:

**Docker Compose (simplest, one host):**
```
copy .env.example .env   # set BETTER_AUTH_SECRET (and APP_URL when public)
docker compose up --build
```
This starts the app (web + worker + migrations on boot), PostgreSQL 17 and Redis 7.
Without Docker env overrides the app also runs fine as a single process.

**Manual:** set `DATABASE_URL` (managed PostgreSQL) and `REDIS_URL`, run
`npm run build && npm start` for the web app and `npm run worker` as a separate
process, and configure S3-compatible storage + SMTP.

Honest deploy status: the Dockerfile and compose file are written for the prod
path (managed Postgres + Redis + S3 + SMTP) but the image build itself has NOT
been run yet in CI; the BullMQ/Redis and S3 code paths are implemented but only
the embedded (PGlite + DB queue + local disk) paths are tested live. Those are
the first things to verify on the first real deployment.

## Status

See CHECKLIST.md for the full phase checklist and tested/not-tested state.
