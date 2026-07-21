# TLDL — Agent Guidelines & System Reference

> **PURPOSE:** This document is the authoritative reference for AI agents working on the TLDL project. It describes the full system architecture, file structures, data models, and operational rules so agents can start working **without additional investigation**.

> **⚠️ TRANSFORMATION IN PROGRESS (as of 2026-06):** This repository (`tldl-brain`) is a fork of **tldl-app** being transformed into **TLDL Brain** — an LLM-powered knowledge system that turns ingested articles into a structured wiki (entities/concepts with `[[wikilinks]]`) and a daily knowledge podcast. **This document describes the current code state, which is still largely tldl-app.** For the target architecture and all design decisions, read `.agents/prd.md`, `.agents/pdd.md`, and `packages/jobs/assets/SCHEMA.md` (wiki conventions). Keep this file in sync as the transformation lands.

---

## 1. Mandatory Rules

1. **Planning:** Create PRD, PDD, and Architecture Design in `.agents/` before any implementation.
2. **Steering:** Log every session in `.agents/logs/[YYYY-MM-DD-task-name]/` containing `requirement.md`, `design.md`, and `tasklist.md`.
3. **Next Actions:** Read `.agents/issues/NEXT.md` **before any task**. It lists open issues by priority. Update issue statuses before and after work.
4. **Style:** Follow [Google Style Guides](https://google.github.io/styleguide/).
5. **Git Commit Rule:** Whenever a substantial batch of changes is made to any project in this repo (including new projects added in the future), **always create a git commit** for the changes. Never leave meaningful, related work uncommitted at the end of a session.

---

## 2. What is TLDL?

**TLDL (Too Long; Didn't Listen)** converts saved web articles into a personalized daily podcast.

**User flow:** Save articles via a Chrome extension → articles are summarized by AI → a daily podcast episode is generated with TTS → delivered as an RSS feed to any podcast app.

---

## 3. System Architecture

**Deployment model (as of 2026-07):** Server runs **locally**. Jobs run on **Cloud Run** (with local fallback via Hermes cron).

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  Chrome          │────▶│  macOS localhost │────▶│  Firestore      │
│  Extension       │     │  API (Hono) :8080│     │  (tldl-brain)   │
└─────────────────┘     └──────────────────┘     └─────────────────┘
        │                ▲                              │
        │  Cloudflare    │                              │
        │  tldl.agektmr  │                              │
        │  .dev          │                              │
        └────────────────┘                              │
                                                        │
          ┌─────────────────────────────────────────────┘
          ▼                     ▼
┌──────────────────┐   ┌──────────────────┐
│  Summarizer      │   │  Podcaster       │
│  (Cloud Run Job) │   │  (Cloud Run Job  │
│  or local cron   │   │  or local cron   │
└────────┬─────────┘   └────────┬─────────┘
         │                      │
         ▼                      ▼
┌──────────────────┐   ┌──────────────────┐
│  Gemini          │   │  Gemini TTS      │
│  Summarize       │   │  → GCS → RSS     │
└──────────────────┘   └──────────────────┘
```

**Key points:**
- **Server (`tldl-api`)**: Always runs locally on macOS. MUST start from `packages/server/` directory.
- **Jobs (`podcaster`, `summarizer`, etc.)**: Run on Cloud Run Jobs, or locally via Hermes cron scripts with `LOCAL_JOB_RUN=true`.
- **Domain**: `tldl.agektmr.dev` → Cloudflare → localhost:8080 (via Cloudflare Tunnel or direct DNS when applicable).
- **Firestore**: `tldl-brain` project. ADC impersonation for local auth.

**Dev server startup:**
```bash
cd packages/server && npx tsx src/index.ts
# or: pnpm --filter @tldl/server dev
```
⚠️ Must start from `packages/server/` — pnpm workspace resolution requires it for `hono/jsx` imports.

---

## 4. Tech Stack

| Component       | Technology                                    |
|-----------------|-----------------------------------------------|
| Runtime         | Node.js 20+, TypeScript (ES2022, ESM)         |
| Package Manager | pnpm 9+ (workspace monorepo)                  |
| API Framework   | **Hono** (`@hono/node-server`)                |
| Database        | **Google Cloud Firestore**                    |
| Storage         | **Google Cloud Storage** (GCS)                |
| Scraping        | Puppeteer + Mozilla Readability               |
| Summarization   | Gemini Flash (`@google/genai`)                |
| Scripting       | Gemini Flash                                  |
| TTS             | Gemini TTS (`gemini-3.1-flash-tts-preview`)   |
| Extension       | Chrome Manifest V3, built with Vite           |
| Deployment      | Cloud Run + Cloud Build                       |
| Testing         | Vitest                                        |

---

## 5. Project File Structure

```
tldl-brain/
├── .agents/                    # All documentation (this file, PRD, PDD, logs, etc.)
│   ├── AGENTS.md               #   This file — comprehensive agent reference
│   ├── architecture-design.md  #   Technical architecture (TLDL Brain)
│   ├── prd.md                  #   Product Requirements Document (TLDL Brain)
│   ├── pdd.md                  #   Product Design Document (TLDL Brain)
│   ├── gemini-auth.md          #   Gemini API auth architecture
│   ├── logs/                   #   Session logs (kebab-case, date-prefixed)
│   └── superpowers/            #   Feature plans & specs
├── scripts/
│   ├── deploy.sh               # Deploy to Cloud Run
│   └── setup-scheduler.sh      # Set up Cloud Scheduler triggers
├── packages/
│   ├── server/                 # @tldl/server — Hono web server (see §6)
│   ├── jobs/                   # @tldl/jobs — Batch jobs (see §7)
│   ├── extension/              # @tldl/extension — Chrome extension (see §8)
│   └── shared/                 # @tldl/shared — Shared types, constants, utilities (see §9)
├── package.json                # Root: workspace scripts
├── pnpm-workspace.yaml         # Workspace definition: packages/*
├── tsconfig.base.json          # Shared TS config (strict, ES2022, ESM/bundler)
├── firebase.json               # Firestore emulator config (port 8081)
├── firestore.indexes.json      # Composite index definitions
├── cloudbuild.yaml             # Cloud Build pipeline
├── .env.example                # Environment variable template
└── .env                        # Local env vars (git-ignored)
```

---

## 6. Package: `@tldl/server` (`packages/server/`)

The Hono HTTP server — **runs locally on macOS** (not Cloud Run as of 2026-07). Serves the web UI (JSX pages), REST API, and public feeds.

⚠️ **Critical**: MUST start from `packages/server/` directory. pnpm workspace resolution requires it for `hono/jsx` imports. Starting from the monorepo root will cause `ReferenceError: React is not defined` or `Cannot find package 'hono'`.

⚠️ **JSX pragma**: Do NOT add `/** @jsxImportSource hono/jsx */` to TSX files. It's already set globally in `tsconfig.json` (`"jsxImportSource": "hono/jsx"`). Adding the per-file pragma breaks `tsx` (esbuild) at runtime.

```
packages/server/
├── Dockerfile                  # Production container
├── package.json                # deps: hono, @google-cloud/firestore, @google-cloud/storage,
│                               #       @google/genai, @mozilla/readability
├── vitest.config.ts
├── tsconfig.json               # extends ../../tsconfig.base.json
├── public/                     # Static assets served at /*
└── src/
    ├── env.ts                  # Loads .env from monorepo root via dotenv
    ├── index.ts                # App entrypoint — route mounting, CORS, server start
    ├── lib/
    │   ├── auth.ts             # authMiddleware (session/token), tokenInUrlMiddleware (RSS token)
    │   ├── firestore.ts        # Firestore client & `collections` object (all collection refs)
    │   ├── gemini.ts           # Gemini AI client for inline summarization
    │   ├── markdown.ts         # Lightweight markdown-to-HTML renderer
    │   ├── html-to-markdown.ts # HTML → markdown conversion
    │   ├── cloud-run-jobs.ts   # Trigger Cloud Run jobs from the API
    │   ├── job-queue.ts        # Job queueing helpers
    │   ├── webhook.ts          # Webhook dispatch (+ webhook-providers/)
    │   └── types.ts            # AppVariables (userId, user, rssToken on Hono context)
    ├── api/                    # JSON API routes
    │   ├── auth.ts             # POST /api/auth/signup, /login, /logout
    │   ├── passkey.ts          # /api/auth/passkey — WebAuthn registration/login
    │   ├── users.ts            # GET/PUT /api/users
    │   ├── articles.ts         # GET /api/articles
    │   ├── config.ts           # GET/PUT /api/config — podcast settings
    │   ├── rss.ts              # /api/rss — RSS feed subscription management
    │   ├── episodes.ts         # /api/episodes
    │   ├── feed.ts             # GET /feed/:rssToken.xml — podcast RSS feed
    │   ├── jobs.ts             # /api/jobs — job status/trigger
    │   ├── notifications.ts    # /api/notifications
    │   └── webhooks.ts         # /api/webhooks
    ├── pages/                  # Page route handlers (JSX)
    │   ├── login.tsx, signup.tsx, dashboard.tsx, add.tsx
    │   ├── articles-page.tsx, episodes-page.tsx, transcript.tsx
    └── view/                   # Presentational JSX components (layout, sidebar, components/)
```

### API Route Map (mounted in `src/index.ts`)

| Method | Path                    | Auth              | Description                        |
|--------|-------------------------|-------------------|------------------------------------|
| POST   | `/api/auth/signup`      | Invitation code   | Create new user                    |
| POST   | `/api/auth/login`       | Email/password    | Login, set session cookie          |
| POST   | `/api/auth/logout`      | Session           | Clear session                      |
| *      | `/api/auth/passkey/*`   | Varies            | WebAuthn (passkey) ceremonies      |
| GET    | `/api/users/config`     | Session/Bearer    | Get podcast settings               |
| PUT    | `/api/users/config`     | Session/Bearer    | Update podcast settings            |
| GET    | `/api/articles`         | Session/Bearer    | List saved articles (paginated)    |
| GET    | `/api/episodes`         | Session/Bearer    | List episodes                      |
| GET    | `/api/jobs`             | Session/Bearer    | Job run status / trigger           |
| *      | `/api/webhooks`, `/api/notifications` | Varies | Webhooks & notifications |
| POST   | `/add`                  | Session/Bearer    | BRAIN: save URL → `sources` doc (status `queued`) |
| GET    | `/api/sources`          | Session/Bearer    | BRAIN: list sources + processing status |
| GET    | `/wiki`                 | Session cookie    | BRAIN: wiki index (from `wiki_pages`) |
| GET    | `/wiki/:type/:slug`     | Session cookie    | BRAIN: rendered wiki page ([[wikilinks]] resolved) |
| GET    | `/audio/:token/:date.mp3` | Token in URL    | BRAIN: stream episode MP3 (Range support) |
| GET    | `/api/rss`              | Session/Bearer    | RSS feed subscriptions             |
| GET    | `/feed/:rssToken.xml`   | Token in URL      | Podcast RSS feed (Brain episodes + legacy digests) |
| GET    | `/dashboard`            | Session cookie    | Web dashboard                      |
| GET    | `/transcript/:date`     | Session cookie    | Episode transcript                 |
| GET    | `/articles`             | Session cookie    | Paginated article list page        |
| GET    | `/episodes`             | Session cookie    | Paginated episode list page        |

### Authentication

Two middleware functions in `lib/auth.ts`:

- **`authMiddleware`** — Validates session token from `session` cookie or `Authorization: Bearer <token>` header. Falls back to `rssToken`-based auth for backward compatibility.
- **`tokenInUrlMiddleware`** — Extracts user from RSS token in URL path (used by feed, dashboard, transcript).

---

## 7. Package: `@tldl/jobs` (`packages/jobs/`)

Batch processing jobs, each a standalone script run via `tsx`.

```
packages/jobs/
├── Dockerfile                  # Container for Cloud Run jobs
├── package.json                # deps: puppeteer, @mozilla/readability, jsdom, @google/genai,
│                               #       @google-cloud/text-to-speech, music-metadata
├── tsconfig.json
└── src/
    ├── wikifetch.ts            # BRAIN — hourly: scrape queued sources → raw/articles/
    ├── wikibuild.ts            # BRAIN — hourly: extract entities/concepts → wiki pages
    ├── podcastgen.ts           # BRAIN — hourly: narrate last-24h wiki updates → podcast/
    ├── summarizer.ts           # LEGACY (retired): scrape + summarize pending articles
    ├── podcaster.ts            # LEGACY (retired): generate podcast from summaries
    ├── cleanup.ts              # LEGACY (retired): Brain keeps episodes forever
    ├── rss-fetcher.ts          # Every 6h: fetch RSS feeds (NOT wired into sources in MVP)
    ├── migrate-multi-user.ts   # One-off migration script
    ├── migrate-summaries.ts    # One-off migration script
    ├── cleanup.test.ts
    ├── ../assets/SCHEMA.md     # Wiki rulebook — embedded in wikibuild prompts,
    │                           #   synced to /wiki/SCHEMA.md at job start
    └── lib/
        ├── env.ts              # Loads .env from monorepo root
        ├── firestore.ts        # Firestore client (same pattern as server)
        ├── lease.ts            # BRAIN — job_locks Firestore lease (overlap → "skipped")
        ├── schema.ts           # BRAIN — SCHEMA.md load + sync (schema_version)
        ├── gemini-wiki.ts      # BRAIN — extractWikiData(), upsertWikiPage(),
        │                       #   generateBriefingScript()
        ├── gemini.ts           # summarizeArticle() (structured markdown summary),
        │                       # generatePodcastScript(), generateShowNotes(),
        │                       # generateAudio() (Gemini TTS, chunked)
        ├── scraper.ts          # scrapeArticle() — Puppeteer + Readability, multi-page
        └── storage.ts          # uploadAudio() — GCS upload or local /tmp fallback
```

### Job Details

| Job             | Schedule    | Entry Script        | What It Does                                                             |
|-----------------|-------------|---------------------|--------------------------------------------------------------------------|
| **Wikifetch** (Brain) | Hourly | `wikifetch.ts`  | Consumes `sources` with status `queued` (limit 50), scrapes with Puppeteer, writes `raw/articles/{slug}.md`, marks `fetched`/`failed` |
| **Wikibuild** (Brain) | Hourly :15 | `wikibuild.ts` | Per `fetched` source: Gemini extraction (SCHEMA.md embedded) → merge/create wiki pages (slug→alias resolution), update `wiki_pages` index, regenerate `index.md` from Firestore, append `log.md`, mark `processed`. Key: `GEMINI_API_KEY` env → user's stored key |
| **Podcastgen** (Brain) | Hourly | `podcastgen.ts` | For users matching `podcastConfig.time`: wiki pages updated in last 24h → briefing script (Gemini) → audio (Gemini TTS) → `podcast/` + `podcast_scripts` doc. `--force` bypasses schedule |
| **Summarizer** (legacy) | retired | `summarizer.ts` | Fetches `pending` articles (limit 50), scrapes with Puppeteer, summarizes with Gemini, updates status to `summarized` or `failed` |
| **Podcaster**   | Hourly      | `podcaster.ts`      | Finds users whose `podcastConfig.time` matches current UTC hour, gathers their `pending` user_articles with `summarized` articles, generates script → audio → uploads to GCS → creates digest → marks user_articles as `podcasted`. `--force` bypasses schedule. |
| **Cleanup**     | Periodic    | `cleanup.ts`        | Deletes `daily_digests` and their GCS audio files older than 30 days     |
| **RSS Fetcher** | Every 6h    | `rss-fetcher.ts`    | Fetches all registered RSS feeds, parses entries, deduplicates by URL hash, stores new entries |

### Running Jobs Locally

```bash
pnpm emulator                  # Terminal 1: Firestore emulator
pnpm wikifetch:local            # Terminal 2: Brain article fetcher against emulator
pnpm wikibuild:local            # Terminal 2: Brain wiki builder against emulator
pnpm podcastgen:local           # Terminal 2: Brain podcast generator (--force)
pnpm summarizer:local           # Legacy summarizer
pnpm podcaster:local            # Legacy podcaster (--force)
pnpm --filter @tldl/jobs rss-fetcher      # RSS Fetcher
```

Brain jobs write to `WIKI_PATH` (default: git-ignored `./wiki-dev` sandbox).

---

## 8. Package: `@tldl/extension` (`packages/extension/`)

Chrome Manifest V3 extension, built with Vite.

```
packages/extension/
├── package.json                # deps: @tldl/shared; devDeps: vite, @types/chrome
├── vite.config.ts              # Custom manifest.json generation; entry points: popup, background
├── tsconfig.json
├── public/
│   ├── manifest.template.json  # Manifest template (placeholders replaced at build)
│   ├── manifest.json           # Generated at build time (git-ignored)
│   ├── popup.html              # Extension popup UI
│   └── icons/                  # Extension icons
└── src/
    ├── popup.ts                # Popup logic: auth check, save article, show status
    ├── background.ts           # Service worker: handles TLDL_LOGIN/TLDL_LOGOUT messages
    │                           # from web app, validates origin against config
    ├── content.ts              # Content script for x.com/twitter.com article extraction
    └── vite-env.d.ts
```

### Build & Install

```bash
pnpm --filter @tldl/extension build        # Build to dist/
# Load unpacked from packages/extension/dist in chrome://extensions
```

### Key Behaviors

- **`background.ts`**: Listens for `chrome.runtime.onMessageExternal` from the web app. Handles `TLDL_LOGIN` (stores session token) and `TLDL_LOGOUT` (clears storage). Validates sender origin against `config.json`.
- **`content.ts`**: Content script injected into `x.com`/`twitter.com`. Extracts article/tweet content using DOM selectors.
- **`popup.ts`**: Reads stored session token, sends current page URL + title to the API's `/add` endpoint.
- **`vite.config.ts`**: Generates `manifest.json` from template, injects `APP_BASE_URL` from `.env`.

---

## 9. Package: `@tldl/shared` (`packages/shared/`)

Shared library consumed by all other packages via `@tldl/shared` workspace dependency.

```
packages/shared/
├── package.json                # exports: ./dist/index.js; deps: fast-xml-parser
├── vitest.config.ts
├── tsconfig.json
└── src/
    ├── index.ts                # Re-exports: types, constants, url-utils, rss-parser, config.json
    ├── types.ts                # All TypeScript interfaces (see §10 Data Model)
    ├── constants.ts            # Configuration constants (see below)
    ├── url-utils.ts            # normalizeUrl(), hashUrl(), resolveCanonicalUrl()
    ├── rss-parser.ts           # fetchAndParseFeed() — RSS 2.0, Atom, RSS 1.0 (RDF)
    ├── config.json             # Shared config: EXTENSION_ID, ALLOWED_ORIGINS, URL patterns
    └── constants.test.ts
```

### Key Constants (`constants.ts`)

| Constant                           | Value                                           |
|------------------------------------|------------------------------------------------|
| `SUMMARIZER_BATCH_LIMIT`           | `50`                                           |
| `MAX_PAGES_TO_SCRAPE`             | `5`                                            |
| `SUMMARIZATION_MODEL`             | `gemini-flash-latest`                       |
| `SCRIPTING_MODEL`                  | `gemini-flash-latest`                       |
| `TTS_MODEL`                        | `gemini-3.1-flash-tts-preview`                 |
| `TARGET_SCRIPT_WORDS_PER_ARTICLE` | `{ min: 500, max: 750 }`                       |
| `GCS_BUCKET`                       | `tldl-podcasts`                                |

### Shared Config (`config.json`)

```json
{
  "EXTENSION_ID": "cgohlcphddhfaiejjbjocmohngcjgnoe",
  "ALLOWED_ORIGINS": ["http://localhost:8080", "https://tldl.agektmr.com"],
  "ALLOWED_ORIGIN_PATTERNS": ["^https://[a-z0-9-]+\\.agektmr\\.com$"],
  "MANIFEST_URL_PATTERNS": ["http://localhost:8080/*", "https://tldl.agektmr.com/*"]
}
```

### URL Utilities (`url-utils.ts`)

- **`normalizeUrl(url)`** — Normalizes for deduplication: https, lowercase host, strip tracking params, sort query params, remove fragments.
- **`hashUrl(url)`** — SHA-256 hash for Firestore lookups.
- **`resolveCanonicalUrl(submitted, linkCanonical?, ogUrl?)`** — Priority: `<link rel="canonical">` > `<meta og:url>` > normalized URL.

---

## 10. Data Model (Firestore)

### Collections & Their Roles

| Collection           | Document ID        | Purpose                                    |
|----------------------|--------------------|--------------------------------------------|
| `sources`            | `{sourceId}`       | BRAIN: intake queue (`queued→fetched→processed`/`failed`) |
| `wiki_pages`         | `{type}--{slug}`   | BRAIN: wiki page index (aliases, tags, updatedAt) |
| `podcast_scripts`    | `{episodeId}`      | BRAIN: episode metadata (paths are wiki-relative) |
| `job_locks`          | `{jobType}`        | BRAIN: concurrency lease (PDD §4.4)        |
| `users`              | `{userId}`         | User accounts & podcast config             |
| `sessions`           | `{sessionToken}`   | Active login sessions                      |
| `credentials`        | `{credentialId}`   | WebAuthn passkeys (future)                 |
| `articles`           | `{articleId}`      | Shared article content & summaries         |
| `user_articles`      | `{userArticleId}`  | Junction: links users ↔ articles           |
| `daily_digests`      | `{digestId}`       | Generated podcast episodes                 |
| `rss_feeds`          | `{feedId}`         | Subscribed RSS feed URLs                   |
| `user_rss_feeds`     | `{id}`             | Junction: links users ↔ RSS feeds          |
| `rss_feed_entries`   | `{entryId}`        | Individual entries from RSS feeds          |

### Document Schemas

**User** (`/users/{userId}`):
```typescript
{ id, email, passkeyUserId?, rssToken, podcastConfig: { time, timezone, voice }, createdAt, updatedAt }
```

**Article** (`/articles/{articleId}`) — shared across users:
```typescript
{ id, url, canonicalUrl, urlHash, title, hostname, fullText?, summary?, status: 'pending'|'summarized'|'failed', addedAt, errorLog? }
```

**UserArticle** (`/user_articles/{id}`) — per-user ownership (multiple allowed per user+article on different days):
```typescript
{ id, userId, articleId, status: 'pending'|'podcasted', addedAt }
```

**DailyDigest** (`/daily_digests/{id}`):
```typescript
{ id, userId, date, audioGcsPath, audioUrl, script, showNotes, articleIds[], duration?, createdAt }
```

**Session** (`/sessions/{sessionToken}`):
```typescript
{ sessionToken, userId, createdAt, expiresAt }
```

**RssFeed** (`/rss_feeds/{feedId}`):
```typescript
{ id, url, title?, lastFetchedAt?, lastError?, addedAt }
```

**RssFeedEntry** (`/rss_feed_entries/{entryId}`):
```typescript
{ id, feedId, title, url, urlHash, publishedAt, author?, summary?, feedTitle? }
```

### Status Flow

```
Article:      pending → summarized → (consumed by podcaster)
                     → failed

UserArticle:  pending → podcasted
```

### Key Indexes

- `user_articles`: `(userId ASC, status ASC, addedAt DESC)`
- `user_articles`: `(userId ASC, articleId ASC, addedAt DESC)` — for re-add deduplication
- `daily_digests`: `(userId ASC, createdAt DESC)`

---

## 11. Environment Variables

| Variable                          | Required | Description                                       |
|-----------------------------------|----------|---------------------------------------------------|
| `GOOGLE_CLOUD_PROJECT`           | Yes      | GCP project ID                                    |
| `GOOGLE_CLOUD_QUOTA_PROJECT`     | Yes      | API billing project (usually same)                |
| `GEMINI_API_KEY`                 | No        | Deprecated — per-user keys in Firestore via Settings UI |
| `GOOGLE_APPLICATION_CREDENTIALS` | No       | Service account key path (alternative to ADC)     |
| `INVITATION_CODE`                | No       | Signup invitation code (default: `tldl-beta`)     |
| `APP_BASE_URL`                   | No       | Web app URL (default: `http://localhost:8080`)     |
| `FIRESTORE_EMULATOR_HOST`        | No       | Set to `127.0.0.1:8081` for local dev             |

---

## 12. Common Commands

```bash
# Development
pnpm dev                        # Start API server (hot reload, runs from packages/server/)
pnpm --filter @tldl/server dev  # Same, explicit
cd packages/server && npx tsx src/index.ts  # Manual start (no watch)
pnpm emulator                   # Start Firestore emulator (port 8081)
pnpm dev:emulator               # API + emulator together

# Building
pnpm build                      # Build all packages
pnpm --filter @tldl/shared build  # Build shared (must be first)
pnpm --filter @tldl/extension build

# Testing & Quality
pnpm test                       # Run all tests
pnpm typecheck                  # Type-check all packages
pnpm lint                       # Lint all packages

# Batch Jobs (local)
pnpm summarizer:local           # Summarizer against emulator
pnpm podcaster:local            # Podcaster (--force) against emulator

# Deployment
./scripts/deploy.sh             # Deploy to Cloud Run
./scripts/setup-scheduler.sh    # Set up Cloud Scheduler
```

---

## 13. GCP Services Used

| Service                   | Purpose                            |
|---------------------------|------------------------------------|
| Cloud Run **Jobs**        | Hosts podcaster, summarizer, rss-fetcher |
| Cloud Firestore           | Primary database                   |
| Cloud Storage (GCS)       | Podcast audio files                |
| Cloud Scheduler           | Triggers hourly/periodic jobs      |
| Cloud Build               | CI/CD pipeline (builds Docker images for jobs) |
| Gemini API                | Summarization, scripting & TTS     |

⚠️ **API server (`tldl-api`) does NOT run on Cloud Run.** It runs locally (see §6). Only jobs are deployed to Cloud Run.
