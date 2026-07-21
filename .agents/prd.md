### ■ TLDL Brain — Product Requirements Document (PRD)

**1. Vision & Goals**

TLDL Brain is an LLM-powered knowledge system built on top of TLDL's article ingestion pipeline. It transforms raw articles into a structured, compounding knowledge base (LLM Wiki) and generates daily audio briefings from newly added knowledge. The goal is to evolve beyond "read it later" into "understand it forever" — a Second Brain that autonomously organizes, cross-references, and narrates your intellectual diet.

**2. Target User**

* **The Technology Deep Diver:** Follows AI/ML, identity, and general tech developments. Wants not just summaries, but a persistent, queryable knowledge graph that grows smarter over time.

**3. Functional Requirements**

* **3.1 Ingest Layer (Article Fetcher Job)**
* Source URLs enter the system **exclusively via `POST /add`** (Chrome extension or dashboard form), which deduplicates by normalized-URL hash and creates a `sources` document with status `"queued"`. The fetcher job consumes queued sources; it does not discover URLs itself.
* Must scrape article content using Puppeteer + Readability (same as TLDL).
* Must save **raw article text** to `raw/articles/{slug}.md` with YAML frontmatter.
* Must store source metadata (URL, title, hostname, ingested date, sha256) in Firestore `sources` collection for deduplication.

* **3.2 Wiki Layer (Wiki Builder Job)**
* Must read raw articles from `raw/articles/`.
* Must extract entities (people, companies, products, models), concepts, and relationships using Gemini.
* Must create or update Wiki pages in `entities/` and `concepts/` with YAML frontmatter and `[[wikilinks]]`.
* Must maintain `index.md` (content catalog) and `log.md` (chronological log).
* Must follow the LLM Wiki Schema defined in `SCHEMA.md`.

* **3.3 Podcast Layer (Podcast Generator Job)**
* Must run daily (configurable time, default 07:00).
* Must read Wiki pages updated in the last 24 hours.
* Must synthesize a podcast script that weaves together new knowledge into a coherent narrative.
* Must generate MP3 using Gemini TTS (same model/config as TLDL: `gemini-3.1-flash-tts-preview`).
* Must save audio to `podcast/audio/` and script to `podcast/scripts/`.
* Must publish RSS feed entry referencing the generated episode.
* Episodes (audio + scripts) are retained **indefinitely** — Brain has no cleanup job. Episode length is intentionally uncapped and scales with the day's wiki updates.

* **3.4 Storage Abstraction**
* Must support both **local filesystem** (development) and **GCS FUSE mount** (Cloud Run) transparently.
* All file I/O goes through a storage abstraction layer (`packages/shared/src/storage.ts`).
* No direct `fs.*` calls in business logic.

* **3.5 Web Layer (API Service)**
* Inherited from tldl-app's `packages/server` (Hono on Cloud Run) and adapted for Brain.
* **Auth:** Must reuse existing session-cookie + passkey login (`api/auth.ts`, `api/passkey.ts`).
* **Source intake:** Must accept article URLs via `POST /add` (Chrome extension and dashboard form), writing to the `sources` collection. Must list sources and their processing status via `GET /api/sources`.
* **Wiki browsing:** Must render Wiki pages (`entities/`, `concepts/`, `comparisons/`, `queries/`) as HTML at `GET /wiki/:type/:slug`, resolving `[[wikilinks]]` to internal links. Must serve a Wiki index page at `GET /wiki` backed by the `wikiPages` Firestore index. Read-only in MVP.
* **Podcast delivery:** Must serve the RSS feed at `GET /feed/:rssToken.xml` (generated dynamically from `podcastScripts`). Must serve episode audio at `GET /audio/:rssToken/:date.mp3` by streaming from the storage layer, **with HTTP Range request support** (required by podcast clients). The Wiki bucket itself must never be publicly readable.
* **Dashboard:** Must show recent episodes, source intake status, and job run history (`jobRuns`).
* **Transcripts:** Must serve episode scripts as web pages at `GET /transcript/:slug`.

**4. Non-Functional Requirements**

* **Scalability:** Cloud Run Jobs scale to zero. Jobs triggered by Cloud Scheduler.
* **Portability:** Same codebase runs on local dev machine and Cloud Run.
* **Observability:** Structured logs per job run; Firestore `jobRuns` collection tracks execution.

**5. Out of Scope (MVP)**

* Wiki editing UI (browsing is read-only; pages are written by jobs, or edited directly via the local mount / Obsidian).
* Wiki full-text search (MVP offers index + tag browsing via the `wikiPages` collection only).
* Auto-generation of `comparisons/` and `queries/` pages (MVP jobs write `entities/` and `concepts/` only; the directories and schema are defined so pages can be added manually via Obsidian, and auto-generation — co-occurrence-triggered comparisons, an "ask the wiki" query feature — is planned for a later phase).
* New browser extension (reuses TLDL extension for URL submission).
* Automatic RSS ingestion (TLDL's `rss-fetcher` is **not** wired into `sources` in MVP — manual curation keeps wiki quality high and LLM cost bounded; planned as a future selective-promotion flow).
* Multi-user support (single-user MVP; architecture allows future extension).
