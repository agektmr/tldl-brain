### ■ TLDL Brain — Product Design Document (PDD)

#### 1. System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                      Cloud Scheduler                            │
│         (Triggers jobs: hourly fetcher, daily podcast)          │
└──────────────┬────────────────────────────┬─────────────────────┘
               │                            │
    ┌──────────▼──────────┐      ┌──────────▼──────────┐
    │  Article Fetcher    │      │ Podcast Generator   │
    │  (Cloud Run Job)    │      │ (Cloud Run Job)     │
    └──────────┬──────────┘      └──────────┬──────────┘
               │                            │
               │         ┌──────────────────┘
               │         │
               ▼         ▼
      ┌────────────────────────────────────┐
      │        GCS FUSE Mount              │
      │   gs://tldl-brain-wiki/ → /wiki/   │
      │                                    │
      │   /wiki/raw/articles/  (Archive)   │
      │   /wiki/entities/      (Summary)   │
      │   /wiki/concepts/      (Summary)   │
      │   /wiki/comparisons/   (Summary)   │
      │   /wiki/queries/       (Summary)   │
      │   /wiki/podcast/                   │
      └────────┬──────────────▲────────────┘
               │              │ read-only mount
               │   ┌──────────┴──────────┐   ◀── Browser (dashboard, /wiki)
               │   │   API Service       │   ◀── Chrome Extension (/add)
               │   │   (Cloud Run)       │   ◀── Podcast App (/feed, /audio)
               │   │   Hono — packages/  │
               │   │   server            │
               │   └──────────┬──────────┘
               ▼              ▼
      ┌────────────────────────────────────┐
      │        Firestore (Metadata)        │
      │                                    │
      │   sources/        - Deduplication  │
      │   wikiPages/      - Page index     │
      │   wikiLog/        - Audit log      │
      │   podcastScripts/ - Episode mgmt   │
      │   jobRuns/        - Execution log  │
      └────────────────────────────────────┘
```

**1.1 Tech Stack**

| Layer | Technology | Reason |
|-------|-----------|--------|
| Language | TypeScript | Forked from TLDL (same codebase) |
| Framework | Hono (minimal) | Reused from TLDL server |
| Batch Jobs | Cloud Run Jobs | Event-driven, scales to zero |
| Scheduler | Cloud Scheduler | Cron-like triggers |
| Database | Firestore | Same as TLDL; metadata + indexes |
| File Storage | GCS + FUSE | File-system semantics over cloud storage |
| LLM | Gemini 3.0 Flash (text), Gemini 3.1 Flash TTS Preview (audio) | Reused from TLDL |
| Scraping | Puppeteer + @mozilla/readability | Reused from TLDL |

**1.2 GCS FUSE Configuration (Cloud Run)**

```yaml
# cloudbuild.yaml or gcloud run jobs deploy --volume flag
volumes:
  - name: wiki-volume
    csi:
      driver: gcsfuse.run.googleapis.com
      volumeAttributes:
        bucketName: tldl-brain-wiki
        # implicit-dirs: auto-create directory structure
        # metadata-cache-ttl-secs=0: jobs must not see stale file metadata
        mountOptions: "implicit-dirs,file-mode=0644,dir-mode=0755,metadata-cache-ttl-secs=0"

containers:
  - image: gcr.io/PROJECT/tldl-brain-jobs
    volumeMounts:
      - name: wiki-volume
        mountPath: /wiki
    env:
      - name: WIKI_PATH
        value: "/wiki"
      - name: WIKI_STORAGE_TYPE
        value: "gcs_fuse"
```

**1.3 Local Development Equivalent**

```bash
# .env.local
WIKI_STORAGE_TYPE=local
# Default is a git-ignored sandbox so a buggy dev run can never corrupt the
# real wiki. Point at the live wiki only as an explicit opt-in.
WIKI_PATH=./wiki-dev
# WIKI_PATH=/Users/agektmr/Documents/hermes-data/Agent  # live wiki (opt-in)
# GCS_BUCKET=tldl-brain-wiki  # Only used in Cloud Run
```

No code changes needed between local and Cloud Run. The storage abstraction handles both.

---

#### 2. Storage Abstraction Layer

**`packages/shared/src/storage.ts`**

```typescript
/**
 * Unified file storage interface.
 * Works transparently over local filesystem or GCS FUSE mount.
 */
interface WikiStorage {
  readFile(path: string): Promise<string>;
  writeFile(path: string, content: string): Promise<void>;
  fileExists(path: string): Promise<boolean>;
  listFiles(dir: string, pattern?: string): Promise<string[]>;
  mkdirp(dir: string): Promise<void>;
  stat(path: string): Promise<{ size: number; mtime: Date }>;
}

// Implementation factory
function createStorage(): WikiStorage {
  const type = process.env.WIKI_STORAGE_TYPE || 'local';
  const basePath = process.env.WIKI_PATH || process.cwd();

  if (type === 'gcs_fuse' || type === 'local') {
    // GCS FUSE presents a POSIX filesystem — use standard fs module
    return new LocalStorageAdapter(basePath);
  }

  throw new Error(`Unknown storage type: ${type}`);
}

// Note: A GCS SDK adapter could be added later without changing business logic.
```

**Why GCS FUSE over GCS SDK?**
- The LLM Wiki pattern relies on standard file operations (`readFile`, `writeFile`, `readdir`).
- GCS FUSE allows the same code to run locally and on Cloud Run without modification.
- Directory listing (needed for index.md updates) is natively supported.

---

#### 3. Firestore Schema

**3.1 `/sources/{sourceId}`**

Tracks every article URL fetched to prevent duplicate ingestion.

| Field | Type | Description |
|-------|------|-------------|
| `url` | string | Original article URL |
| `urlHash` | string | SHA256 of normalized URL (indexed) |
| `title` | string | Article title |
| `hostname` | string | Source domain |
| `status` | enum | `"queued"`, `"fetched"`, `"processed"`, `"failed"` |
| `filePath` | string | Path in raw/ directory |
| `sha256` | string | Hash of raw content |
| `ingestedAt` | timestamp | When first fetched |
| `processedAt` | timestamp | When wiki builder finished |

**3.2 `/wikiPages/{type}--{slug}`**

Index of all Wiki pages for fast querying (e.g., "what was updated today?").
Document ID is composite (`entity--gemini`, `concept--gemini`) because slugs
are only unique within a type.

| Field | Type | Description |
|-------|------|-------------|
| `slug` | string | File slug, e.g., `transformer-architecture` |
| `title` | string | Human-readable title |
| `type` | enum | `"entity"`, `"concept"`, `"comparison"`, `"query"` |
| `aliases` | string[] | Normalized alternate names — entity resolution (see SCHEMA.md §3) |
| `tags` | string[] | From taxonomy (e.g., `["model", "architecture"]` ) |
| `sources` | string[] | Source IDs this page derives from |
| `wikilinks` | string[] | Outbound [[links]] from this page |
| `createdAt` | timestamp | First creation |
| `updatedAt` | timestamp | Last update |
| `confidence` | enum | `"high"`, `"medium"`, `"low"` |
| `contested` | boolean | Has unresolved contradictions |

**3.3 `/podcastScripts/{episodeId}`**

| Field | Type | Description |
|-------|------|-------------|
| `date` | string | YYYY-MM-DD |
| `title` | string | Episode title |
| `scriptFilePath` | string | Path to script markdown |
| `audioFilePath` | string | Path to MP3 |
| `sourceWikiPages` | string[] | Slugs of pages used for this episode |
| `durationMinutes` | number | Estimated/actual duration |
| `status` | enum | `"draft"`, `"generated"`, `"published"` |
| `createdAt` | timestamp | |

**3.4 `/jobRuns/{runId}`** (reused from TLDL, extended)

| Field | Type | Description |
|-------|------|-------------|
| `jobType` | enum | `"wikifetch"`, `"wikibuild"`, `"podcastgen"` |
| `status` | enum | `"running"`, `"completed"`, `"failed"`, `"skipped"` (lease held by another run) |
| `startedAt` | timestamp | |
| `completedAt` | timestamp | |
| `errorSummary` | string? | Most relevant error message, if failed (full logs go to Cloud Logging, not Firestore — avoids unbounded doc growth) |
| `itemsProcessed` | number | URLs processed / pages updated |

---

#### 4. Job Specifications

**4.1 Job A: Article Fetcher (`wikifetch`)**

*Trigger:* Cloud Scheduler — hourly (`0 * * * *`)

*Flow:*
```
1. Query /sources where status == "queued"
   (URLs are enqueued by POST /add, which already deduplicated by urlHash)
2. For each source:
   a. Scrape with Puppeteer + Readability
   b. Save raw text to /wiki/raw/articles/{slug}.md with frontmatter
   c. Compute sha256 of content body
   d. Update /sources/{id}: status → "fetched", filePath, sha256
      (on scrape error: status → "failed", record error)
3. Log counts: fetched, failed
```

*Raw file format:*
```markdown
---
source_url: https://example.com/article
ingested: 2026-06-06
sha256: a1b2c3...
---

# Article Title

Full scraped text content...
```

**4.2 Job B: Wiki Builder (`wikibuild`)**

*Trigger:* Cloud Scheduler — hourly, offset 15 min after fetcher (`15 * * * *`)

*Flow:*
```
0. Sync SCHEMA.md: copy packages/jobs/assets/SCHEMA.md → /wiki/SCHEMA.md
   if schema_version is newer; load it for prompt embedding
1. Query /sources where status == "fetched"
2. For each source:
   a. Read raw file from /wiki/raw/articles/
   b. Send to Gemini with Wiki extraction prompt
   c. Parse response:
      - entities: [{ name, type, keyFacts, related }]
      - concepts: [{ name, definition, relatedConcepts }]
   d. For each entity/concept:
      - Resolve against /wikiPages: normalize name per SCHEMA.md §3,
        match by slug first, then by aliases
      - If matched: read /wiki/{type}/{slug}.md, merge new info,
        bump updatedAt, append newly discovered aliases
      - If no match: create page with frontmatter + cross-links
        (creation threshold per SCHEMA.md §6 — no pages for passing mentions)
   e. Update /wikiPages index document
3. Update index.md — regenerated from the /wikiPages Firestore index,
   NOT from a directory listing (FUSE readdir is slow and costs Class A ops)
4. Append to log.md
5. Mark source as "processed"
```

*LLM Prompt — Wiki Page Extraction:*
```
You are a knowledge extraction engine. Read the article below and produce structured wiki data.

For each entity mentioned (person, company, product, model, framework):
- name
- type: person | company | product | model | framework | org
- key facts (bullet list)
- related entities (names of other entities it connects to)

For each concept mentioned (technology, technique, standard, protocol):
- name
- type: technology | technique | standard | protocol | concept
- definition (1-2 sentences)
- related concepts

Article:
{{rawArticleText}}

Return JSON:
{
  "entities": [...],
  "concepts": [...],
  "summary": "One-paragraph overview of the article"
}
```

*LLM Prompt — Page Merge/Create:*
```
Existing wiki page for "{{entityName}}":
{{existingPageContent}}

New information from article:
{{extractedInfo}}

Update the page:
1. Incorporate new facts without losing existing ones
2. If contradictions exist, note both with dates
3. Update [[wikilinks]] to include new related pages
4. Bump the `updated` date
5. Return the complete updated markdown
```

**4.3 Job C: Podcast Generator (`podcastgen`)**

*Trigger:* Cloud Scheduler — hourly (`30 * * * *`). Inherits TLDL's podcaster
scheduling: the job compares each user's `podcastConfig.time` + `timezone`
against the current hour and generates only for matching users (a single user
in MVP, but the config-driven mechanism is kept). `--force` bypasses the check.

*Flow:*
```
1. Query /wikiPages where updatedAt is within the last 24 hours
   (rolling window — the job fires at the user's configured local time)
2. Read each updated page content
3. Synthesize podcast narrative:
   a. Identify "lead story" (most significant update)
   b. Group related updates into themes
   c. Write transitions between topics
4. Generate script using same prompt style as TLDL:
   - Opening greeting with date
   - ~5 min per major topic
   - Conversational, NPR-style tone
   - Sign-off
5. Generate TTS audio with Gemini 3.1 Flash TTS (same config as TLDL)
6. Save:
   - script → /wiki/podcast/scripts/YYYY-MM-DD.md
   - audio → /wiki/podcast/audio/YYYY-MM-DD.mp3
7. Create /podcastScripts/{id} document (status: "published")
```

*RSS Feed:* No feed file is written by this job. The API service generates the
feed dynamically from `/podcastScripts` (same pattern as TLDL's `feed.ts`).
See §5 Web Layer.

**4.4 Concurrency & Idempotency**

GCS FUSE provides no file locking, so coordination happens in Firestore;
the filesystem is the data plane only.

*Why partial reads are not a concern:* GCS objects become visible atomically
on close — a reader sees the old version or the new version, never a partial
write. Combined with `metadata-cache-ttl-secs=0` (§1.2), jobs always see
committed file states.

*Same-job overlap (run exceeds its schedule interval):*
- Each job acquires a **lease** at startup: a Firestore transaction creates the
  `/jobRuns/{runId}` doc only if no run of the same `jobType` is `"running"`
  and younger than the job's execution timeout. If the lease is held, the new
  run exits immediately (logged as `"skipped"`).
- Cloud Run Jobs task timeout is set below the schedule interval
  (fetcher/builder: 50 min; podcastgen: 12 h) so a crashed run's lease
  always expires before the next slot.

*Cross-job handoff:* The fetcher sets `sources.status = "fetched"` only after
the raw file is fully written, so the builder never reads a file that isn't
complete. `podcastgen` only reads wiki pages (its writes go to `podcast/`).

*Wiki Builder idempotency (crash mid-source, then re-run):*
- Before merging extracted info into a page, check whether the source ID is
  already listed in the page's `sources:` frontmatter — if so, skip that page
  (it was merged in the crashed run).
- A source is marked `"processed"` only after all its pages, the `wikiPages`
  index docs, `index.md`, and `log.md` are written. Re-running a half-finished
  source is therefore safe: completed pages are skipped, missing ones are
  created.
- `log.md` is append-only; a re-run may produce a duplicate log line, which is
  acceptable (the log is informational, not authoritative — Firestore is).

---

#### 5. Web Layer (API Service)

Inherited from tldl-app's `packages/server` (Hono on Cloud Run). The service is
deployed as a Cloud Run **service** (always routable, scales to zero) and mounts
the same GCS FUSE volume as the jobs, **read-only**.

**5.1 Route Map**

| Method | Path                        | Auth            | Source        | Description                                  |
|--------|-----------------------------|-----------------|---------------|----------------------------------------------|
| POST   | `/api/auth/login` etc.      | —               | Reuse as-is   | Session + passkey auth (`auth.ts`, `passkey.ts`) |
| POST   | `/add`                      | Session/Bearer  | Adapt         | Save URL → create `/sources` doc (status: `"queued"`) |
| GET    | `/api/sources`              | Session/Bearer  | NEW           | List sources with processing status          |
| GET    | `/wiki`                     | Session cookie  | NEW           | Wiki index page (from `wikiPages` collection) |
| GET    | `/wiki/:type/:slug`         | Session cookie  | NEW           | Rendered Wiki page (markdown → HTML)         |
| GET    | `/feed/:rssToken.xml`       | Token in URL    | Adapt         | Podcast RSS (dynamic, from `podcastScripts`) |
| GET    | `/audio/:rssToken/:date.mp3`| Token in URL    | NEW           | Stream episode MP3 from storage layer        |
| GET    | `/transcript/:slug`         | Session cookie  | Adapt         | Episode script as web page                   |
| GET    | `/dashboard`                | Session cookie  | Adapt         | Episodes, sources, job run history           |
| GET    | `/api/jobs`                 | Session/Bearer  | Reuse         | Job run status (`jobRuns`)                   |

**5.2 Audio Delivery**

The Wiki bucket contains private knowledge (raw articles, wiki pages), so it is
**never made publicly readable**. Instead:

- `podcastgen` stores a **relative path** (`podcast/audio/YYYY-MM-DD.mp3`) in
  `/podcastScripts/{id}.audioFilePath`.
- The feed builds enclosure URLs as `{APP_BASE_URL}/audio/{rssToken}/{date}.mp3`.
- The `/audio` route validates the token, then streams the file through the
  storage abstraction with **HTTP Range support** (`206 Partial Content`,
  `Accept-Ranges: bytes`) — required by Apple Podcasts and most clients.

**5.3 Wiki Rendering**

- Markdown is rendered with the existing `lib/markdown.ts` renderer, extended
  to resolve `[[wikilinks]]`:
  - Look up the link text against `wikiPages` (slug, title, then aliases).
  - Resolved → `<a href="/wiki/{type}/{slug}">`; unresolved → plain text with a
    `.broken-link` class (page may be created later).
- YAML frontmatter is parsed and shown as a metadata block (tags, sources,
  confidence, updated).
- The `/wiki` index lists pages grouped by `type`, sorted by `updatedAt`,
  queried from Firestore (not from a directory listing).

---

#### 6. File System Layout

```
/wiki/  (root — GCS FUSE mount or local path)
├── SCHEMA.md              # Tag taxonomy, conventions, thresholds
│                          #   Source of truth: packages/jobs/assets/SCHEMA.md
│                          #   (git-managed; jobs sync it here at startup when
│                          #   the repo copy has a newer schema_version)
├── index.md               # Content catalog
├── log.md                 # Chronological action log
│
├── raw/                   # Archive Memory — immutable sources
│   ├── articles/
│   │   └── karpathy-llm-wiki-2026.md
│   └── papers/            # (future: PDF ingestion)
│
├── entities/              # Entity pages
│   ├── openai.md
│   ├── sam-altman.md
│   └── gemini.md
│
├── concepts/              # Concept pages
│   ├── transformer-architecture.md
│   ├── rag-pattern.md
│   └── passkeys-webauthn.md
│
├── comparisons/           # Comparison pages (MVP: manual only — no job
│   └── gemini-vs-gpt4.md  #   writes here; auto-generation is post-MVP)
│
├── queries/               # Filed query results (MVP: manual only — an
│   └── llm-wiki-vs-rag.md #   "ask the wiki" feature is post-MVP)
│
└── podcast/
    ├── scripts/
    │   └── 2026-06-06.md
    └── audio/
        └── 2026-06-06.mp3
```

---

#### 7. Environment Variable Reference

| Variable | Local Dev | Cloud Run | Description |
|----------|-----------|-----------|-------------|
| `WIKI_STORAGE_TYPE` | `local` | `gcs_fuse` | Storage backend selector |
| `WIKI_PATH` | `./wiki-dev` (sandbox; live wiki is opt-in) | `/wiki` | Base filesystem path |
| `GCS_BUCKET` | — | `tldl-brain-wiki` | Bucket name (for SDK fallback) |
| `GOOGLE_CLOUD_PROJECT` | `tldl-brain` | `tldl-brain` | GCP project ID |
| `FIRESTORE_EMULATOR_HOST` | `127.0.0.1:8081` | — | Local emulator |
| `GEMINI_API_KEY` | Required | Required | Via user config or env |
| `APP_BASE_URL` | `http://localhost:8080` | `https://brain.agektmr.com` | Public base URL for feed/audio/transcript links |

---

#### 8. Package Structure

```
tldl-brain/
├── packages/
│   ├── jobs/
│   │   ├── assets/
│   │   │   └── SCHEMA.md             # Wiki rulebook — embedded in Wiki Builder
│   │   │                             #   prompts, synced to /wiki/SCHEMA.md (NEW)
│   │   ├── src/
│   │   │   ├── wikifetch.ts          # Article Fetcher Job (NEW)
│   │   │   ├── wikibuild.ts          # Wiki Builder Job (NEW)
│   │   │   ├── podcastgen.ts         # Podcast Generator Job (MODIFIED from TLDL)
│   │   │   ├── lib/
│   │   │   │   ├── storage.ts        # Storage abstraction (NEW)
│   │   │   │   ├── wiki-utils.ts     # Wiki page operations (NEW)
│   │   │   │   ├── firestore.ts      # Extended collections
│   │   │   │   ├── gemini.ts         # Reused from TLDL
│   │   │   │   ├── scraper.ts        # Reused from TLDL
│   │   │   │   └── ...
│   │   └── package.json
│   ├── server/
│   │   └── src/
│   │       ├── api/
│   │       │   ├── sources.ts        # List/add sources (NEW)
│   │       │   ├── audio.ts          # Stream episode MP3, Range support (NEW)
│   │       │   ├── feed.ts           # RSS feed (ADAPTED: podcastScripts + /audio URLs)
│   │       │   ├── auth.ts           # Session + passkey auth (reused from TLDL)
│   │       │   └── jobs.ts           # Job run status (reused from TLDL)
│   │       ├── pages/
│   │       │   ├── wiki-index.tsx    # Wiki catalog page (NEW)
│   │       │   ├── wiki-page.tsx     # Rendered wiki page (NEW)
│   │       │   ├── dashboard.tsx     # ADAPTED: episodes + sources + job runs
│   │       │   └── transcript.tsx    # ADAPTED: reads script from storage layer
│   │       └── view/                 # JSX components (reused from TLDL)
│   ├── shared/
│   │   └── src/
│   │       ├── storage.ts            # Storage interface + factory (NEW)
│   │       └── ...                   # Reused from TLDL
│   └── extension/                    # Reused from TLDL (optional)
├── devdocs/
│   ├── PRD.md
│   └── PDD.md
└── cloudbuild.yaml
```

---

#### 9. Cross-Reference with TLDL-App

| Component | Source | Action for tldl-brain |
|-----------|--------|----------------------|
| `packages/jobs/src/lib/scraper.ts` | TLDL | Reuse as-is |
| `packages/jobs/src/lib/gemini.ts` | TLDL | Reuse as-is (summarizeArticle, generateAudio) |
| `packages/jobs/src/summarizer.ts` | TLDL | Retire — replaced by `wikifetch.ts` |
| `packages/jobs/src/cleanup.ts` | TLDL | Retire — Brain keeps all episodes and wiki content indefinitely (storage cost is negligible; the wiki never forgets) |
| `packages/jobs/src/rss-fetcher.ts` | TLDL | Not wired into `sources` in MVP (manual `/add` only); kept in tree for the future selective-promotion flow |
| `packages/jobs/src/podcaster.ts` | TLDL | Fork → `podcastgen.ts` (sources are wiki pages, not article summaries) |
| `packages/server/src/api/feed.ts` | TLDL | Adapt — read from `podcastScripts`, enclosure URLs point to `/audio/:token/:date.mp3` |
| `packages/server/src/api/auth.ts`, `api/passkey.ts` | TLDL | Reuse as-is |
| `packages/server/src/pages/*` + `view/*` | TLDL | Reuse layout/components; replace articles/episodes pages with wiki + sources pages |
| `packages/server/src/lib/markdown.ts` | TLDL | Extend with `[[wikilink]]` resolution |
| `packages/shared/src/types.ts` | TLDL | Extend with WikiPage, Source types |

