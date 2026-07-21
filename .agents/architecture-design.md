# Architecture Design - TLDL Brain

## System Overview

TLDL Brain is an LLM-powered knowledge system forked from TLDL. Articles saved
by the user are scraped, distilled into a structured **LLM Wiki** (markdown
pages with `[[wikilinks]]`, organized as entities and concepts), and narrated
as a **daily knowledge podcast** generated from whatever the wiki learned in
the last 24 hours. Where TLDL was "read it later as audio," Brain is
"understand it forever": knowledge compounds in the wiki instead of expiring
with each episode.

Full requirements: `PRD.md`. Detailed design: `PDD.md`. Wiki conventions:
`packages/jobs/assets/SCHEMA.md`.

## Component Architecture

### 1. Chrome Extension (reused from TLDL)
- **Purpose**: Capture article URLs via `POST /add` — the **only** article
  intake path in MVP (no automatic RSS ingestion).
- **Technology**: Manifest V3, Vanilla TypeScript.
- **Auth**: Syncs session token from the web dashboard.

### 2. Web Server (Cloud Run service) — `packages/server`
- **Purpose**: REST API, web dashboard, wiki browser, and podcast delivery.
- **Technology**: Hono, TypeScript, JSX pages. Mounts the wiki GCS volume
  **read-only** via FUSE.
- **Authentication**: Session cookies + WebAuthn passkeys (inherited).
- **Key routes**:
  - `/add`, `/api/sources`: Article intake and status.
  - `/wiki`, `/wiki/:type/:slug`: Read-only wiki browser with `[[wikilink]]`
    resolution (index served from Firestore, page bodies from the mount).
  - `/feed/:rssToken.xml`: Podcast RSS, generated dynamically from Firestore.
  - `/audio/:rssToken/:date.mp3`: Streams episode audio with HTTP Range
    support. The wiki bucket is never public.
  - `/dashboard`, `/transcript/:slug`: Episodes, sources, job run history.

### 3. Batch Jobs (Cloud Run Jobs) — `packages/jobs`
- **Article Fetcher (`wikifetch`)** — hourly:
  - Consumes `sources` docs with status `"queued"` (enqueued by `/add`).
  - Scrapes with Puppeteer + Readability; writes immutable raw markdown to
    `raw/articles/`; marks the source `"fetched"`.
- **Wiki Builder (`wikibuild`)** — hourly, offset 15 min:
  - Extracts entities/concepts from fetched articles with **Gemini Flash**,
    guided by `SCHEMA.md` (embedded in every prompt).
  - Resolves names against the `wikiPages` index (slug, then aliases), then
    merges into existing pages or creates new ones; regenerates `index.md`
    from Firestore; appends to `log.md`; marks the source `"processed"`.
- **Podcast Generator (`podcastgen`)** — hourly, fires at the user's
  configured local time (`podcastConfig.time` + `timezone`, inherited from
  TLDL):
  - Collects wiki pages updated in the last 24 h, synthesizes a narrative
    script with **Gemini Flash**, renders audio with **Gemini TTS**
    (`gemini-3.1-flash-tts-preview`), writes both under `podcast/`.
  - Episodes are retained **indefinitely** — there is no cleanup job.

### Concurrency Model
Coordination lives in Firestore; the filesystem is the data plane. Each job
takes a lease via a `jobRuns` transaction (overlapping runs exit as
`"skipped"`), handoffs are status transitions on `sources`, and the Wiki
Builder is idempotent across crashes (already-merged sources are detected via
page frontmatter). See PDD §4.4.

## Storage

### Wiki Filesystem (GCS + FUSE)
A single bucket (`tldl-brain-wiki`) mounted at `/wiki` on Cloud Run
(`gcsfuse`), or any local directory in development — selected by
`WIKI_STORAGE_TYPE` / `WIKI_PATH` through the storage abstraction in
`packages/shared/src/storage.ts` (no direct `fs.*` in business logic).
Local dev defaults to a git-ignored sandbox (`./wiki-dev`); pointing at the
live wiki is an explicit opt-in.

```
/wiki/
├── SCHEMA.md        # Rulebook (synced from repo)
├── index.md         # Catalog (generated from Firestore)
├── log.md           # Append-only action log
├── raw/articles/    # Immutable scraped sources
├── entities/        # Wiki pages — people, companies, products, models
├── concepts/        # Wiki pages — technologies, standards, protocols
├── comparisons/     # Manual-only in MVP
├── queries/         # Manual-only in MVP
└── podcast/         # scripts/ and audio/ per episode date
```

## Data Model (Firestore)

| Collection       | Purpose                                                |
|------------------|--------------------------------------------------------|
| `users`          | Account, `rssToken`, `podcastConfig` (time/timezone/voice) |
| `sessions`       | Login sessions                                         |
| `credentials`    | WebAuthn passkeys                                      |
| `sources`        | Intake queue & dedup — `queued → fetched → processed` (or `failed`) |
| `wikiPages`      | Page index (doc ID `{type}--{slug}`; aliases, tags, updatedAt, confidence) |
| `podcastScripts` | Episode metadata; `audioFilePath` is a relative wiki path |
| `jobRuns`        | Execution log + concurrency lease (`running/completed/failed/skipped`) |

See PDD §3 for full schemas.

## Infrastructure

- **Compute**: Cloud Run — one service (web), three jobs (wikifetch,
  wikibuild, podcastgen).
- **Database**: Firestore (Native Mode) — metadata, indexes, coordination.
- **Storage**: GCS via FUSE mounts — wiki pages, raw articles, episode audio.
  Private; audio is delivered only through the server.
- **AI**: Gemini API — extraction & merging (Flash), scripting (Flash),
  TTS (`gemini-3.1-flash-tts-preview`).
- **Orchestration**: Cloud Scheduler (hourly crons; podcast timing resolved
  per-user inside the job).
- **CI/CD**: Cloud Build.
