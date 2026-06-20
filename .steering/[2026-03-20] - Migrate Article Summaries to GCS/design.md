# Design: Migrate Article Summaries to GCS Markdown Files

## Architecture

```
Summarizer Job
  ├── Generate summary (Gemini)
  ├── Build markdown: # Title + > Source link + summary content
  ├── Upload to GCS: tldl-summaries/YYYY/MM/{slug}.md
  └── Store summaryUrl + summaryGcsPath in Firestore (no inline summary)

Podcaster Job
  ├── Check article.summaryGcsPath
  ├── If exists: fetchSummary() from GCS
  └── Fallback: use article.summary (inline, legacy)

Dashboard / Articles Page
  ├── If summaryUrl exists: render "View summary →" link
  └── Fallback: render inline <details> expandable (legacy)

Transcript Page
  ├── Audio player (unchanged)
  ├── Article list: link to summaryUrl or original URL
  └── NEW: Podcast script section

RSS Feed
  └── Show notes: link to transcript page (no per-article listing)
```

## Data Model Changes

### Article (Firestore)
- Added `summaryUrl?: string` — public GCS URL
- Added `summaryGcsPath?: string` — GCS object path for SDK access
- `summary?: string` — marked `@deprecated`, kept for backward compat

### Constants
- Added `GCS_SUMMARIES_BUCKET = 'tldl-summaries'`

### URL Utilities
- `generateSlug(title, urlHash)` — URL-safe slug with 8-char hash suffix
- `summaryGcsPath(date, slug)` — returns `YYYY/MM/{slug}.md`

## Storage Layer

- `uploadSummary(gcsPath, markdown)` — emulator: `/tmp/tldl-summaries/`, production: GCS
- `fetchSummary(gcsPath)` — reads from emulator local path or GCS

## Migration Strategy

The summarizer runs a **second pass** after processing pending articles:
- Queries articles where `status == 'summarized'` AND `summaryGcsPath` is missing
- Uploads existing `summary` field content to GCS
- Sets `summaryUrl` and `summaryGcsPath`
- Runs incrementally each hour until all legacy articles are migrated
