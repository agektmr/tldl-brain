# Design — Implementation Notes

## Shared (`@tldl/shared`)
- `src/storage.ts`: `WikiStorage` interface + `LocalStorageAdapter`
  (path-traversal guarded, byte-range reads for HTTP Range) + `createStorage()`
  factory + `WIKI_DIRS` layout map. Exported via the **`@tldl/shared/storage`
  subpath** (not the main barrel) so the extension's Vite build never pulls in
  `node:fs`.
- `src/wiki-utils.ts`: frontmatter parse/serialize (flat YAML subset, legacy
  dialects accepted), `wikiSlug()`, `extractWikilinks()`, `asList()`.
- `types.ts`: `Source`, `WikiPage`, `PodcastScript`; `JobType` extended with
  brain jobs; `JobRunStatus` + `'skipped'`.

## Jobs (`@tldl/jobs`)
- `lib/lease.ts`: Firestore transaction on `job_locks/{jobType}` (TTL-based);
  losing runs are logged to `job_runs` as `"skipped"` (PDD §4.4).
- `lib/schema.ts`: syncs `assets/SCHEMA.md` → `/wiki/SCHEMA.md` by
  `schema_version`; returns content for prompt embedding.
- `lib/gemini-wiki.ts`: `extractWikiData()` (JSON, max 8 items, creation
  threshold in prompt), `upsertWikiPage()` (merge/create, returns full
  markdown), `generateBriefingScript()` (same output contract as the legacy
  script generator so `generateAudio`/`generateLrc` are reused as-is).
- `wikifetch.ts`: queued → scrape (existing scraper) → `raw/articles/{slug}.md`
  (frontmatter: source_id/source_url/title/hostname/ingested) → `fetched`.
- `wikibuild.ts`: key decisions —
  - LLM output is **post-processed deterministically** (`normalizePage`):
    type/key/status/created/updated forced, `source:` → `sources:` normalized,
    this source's URL ensured, aliases unioned. The index stays trustworthy
    even if the LLM ignores instructions.
  - **Disk-but-not-indexed pages** (legacy live wiki) are detected via
    `fileExists` and treated as merges with index backfill — never overwritten.
  - Gemini key: `GEMINI_API_KEY` env first, then the single user's stored
    encrypted key.
  - `index.md` regenerated from Firestore (not FUSE readdir).
- `podcastgen.ts`: forked from podcaster (same hour-matching + per-user key
  pattern); reads `wiki_pages` updated in last 24h, writes
  `podcast/scripts|audio/YYYY-MM-DD[-N].{md,mp3}` via storage layer, creates
  `podcast_scripts` doc with **wiki-relative paths**.

## Server (`@tldl/server`)
- `/add` POST now creates `sources` docs (status `queued`); failed sources are
  re-queued on re-add. Legacy article creation removed.
- `api/sources.ts`: GET /api/sources (status filter, limit).
- `api/audio.ts`: GET /audio/:token/:file — token = userId (same as feed),
  filename whitelist regex, 206/416 Range handling via `storage.readBytes`.
- `pages/wiki.tsx` + `view/wiki.tsx`: /wiki index (grouped by type, from
  Firestore) and /wiki/:type/:slug ([[wikilink]] → markdown links resolved
  slug→alias; unresolved → `.broken-link` span; frontmatter shown as meta).
- `feed.ts`: merges Brain episodes (`podcast_scripts`, enclosure =
  /audio/:token/:file) with legacy `daily_digests`, sorted by createdAt,
  limit 50 — old episodes keep playing.

## Wiring
- Root scripts: `wikifetch:local`, `wikibuild:local`, `podcastgen:local`.
- Indexes: `sources(status,queuedAt)`, `sources(status,fetchedAt)`,
  `podcast_scripts(userId,createdAt DESC)`.
- `.env.example`: WIKI_STORAGE_TYPE/WIKI_PATH (sandbox default), GEMINI_API_KEY
  un-deprecated as Brain fallback. `.gitignore`: `wiki-dev/`.

## Pre-existing issues fixed in passing
- `constants.test.ts` asserted stale word-count values.
- `users.test.ts` lacked `email` (now required by POST /api/users).
- `notifications.test.ts` mock lacked `.count()`.
- Extension typecheck errors (TS7030/TS6133) in background.ts/popup.ts.

## Not done (needs Eiji / deployment)
- Cloud Run job definitions + Cloud Scheduler triggers for the three Brain
  jobs (`scripts/deploy.sh`, `setup-scheduler.sh` untouched).
- GCS FUSE volume mount config for server + jobs (bucket `tldl-brain-wiki`).
- Dashboard page still shows legacy articles; sources/wiki links not yet in
  the sidebar nav.
- No CSS for `.wiki-page-list`, `.broken-link`, `.wiki-meta` classes yet.
- End-to-end run with emulator + real Gemini key not executed in this session.
