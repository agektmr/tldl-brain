# Requirement: Migrate Article Summaries to GCS Markdown Files

## Problem

Article summaries are stored as markdown text directly in the Firestore `articles.summary` field. This approach:
- Bloats Firestore document sizes
- Makes summaries inaccessible as standalone shareable files
- Couples summary content tightly to the database

## Goals

1. Store summaries as standalone markdown files in a dedicated GCS bucket (`tldl-summaries`) at `YYYY/MM/SLUG.md`
2. Each summary markdown includes a link back to the original article
3. Dashboard and articles page: link to summary file instead of inline expandable text
4. Transcript page: show audio player + summary links + podcast script text
5. RSS show notes: link to transcript page instead of listing individual articles

## Backward Compatibility

- Old articles with `summary` but no `summaryUrl` continue to work with inline rendering
- Summarizer's second pass gradually migrates inline-summarized articles to GCS
- Podcaster falls back to `article.summary` when `summaryGcsPath` is unavailable
