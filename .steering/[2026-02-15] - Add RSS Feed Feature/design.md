# RSS Feed Feature — Design

## Data Model
- **`rssFeeds` collection**: Stores globally shared RSS feed URLs with metadata (title, lastFetchedAt, errors).
- **`rssFeedEntries` collection**: Stores individual entries parsed from feeds, deduplicated by URL hash.

## API Design
- `GET/POST/DELETE /api/rss` — CRUD for RSS feed URLs
- `GET /api/rss/entries` — Paginated, chronological entry listing
- `POST /api/rss/entries/:id/add` — Convert entry to article + user_article

## Dashboard
- New "RSS Feeds" card for managing subscriptions
- New "Feed Entries" section showing unified chronological entries with "Add to summarize" buttons

## RSS Fetcher Job
- New Cloud Run Job (`rss-fetcher.ts`) scheduled every 6 hours
- Uses `fast-xml-parser` to parse RSS/Atom XML
- Deduplicates entries by URL hash
- Updates feed metadata on each run

## Decisions
- RSS feeds are globally shared (not per-user) to avoid duplicate fetching
- Feed entries are global — all users who have subscribed to a feed see the same entries
- Entry → article conversion reuses existing article deduplication logic
