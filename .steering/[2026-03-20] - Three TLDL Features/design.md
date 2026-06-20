# Design

## Feature 1: Allow Re-adding Articles from Previous Days

### Logic Change (`packages/api/src/routes/add.ts`)
- Modified `user_articles` query to add `.orderBy('addedAt', 'desc')` to get the most recent entry
- Compare most recent `addedAt` UTC date (`YYYY-MM-DD`) with today's UTC date
- Same day → return "Article already saved" (unchanged behavior)
- Different day → fall through to create a new `user_article` with `status: 'pending'`

### Index
- Added composite index in `firestore.indexes.json`: `user_articles (userId ASC, articleId ASC, addedAt DESC)`

### Test Updates
- Updated mocks in `add.test.ts` to include `email` on user object and `orderBy` in the userArticles chain

## Feature 2: Paginated `/episodes` Page

### New File: `packages/api/src/routes/episodes-page.ts`
- Follows the exact pattern of `articles-page.ts`
- `PAGE_SIZE = 20`
- `fetchEpisodes(userId, page)` queries `daily_digests` ordered by `createdAt desc`
- Table columns: Date, Transcript, Audio, Articles, Duration
- Same dark theme CSS as `/articles`
- Pagination controls (Previous/Next)

### Route Mounting (`packages/api/src/index.ts`)
- Imported `episodesPageRoutes` and mounted at `/episodes`

### Dashboard Link (`packages/api/src/routes/dashboard.ts`)
- Added "View All →" link in Past Episodes section header, matching the articles section pattern

## Feature 3: Editable Titles on `/articles` Page

### Changes (`packages/api/src/routes/articles-page.ts`)
- Added edit button (pencil icon `✎`) with `.btn-edit` class next to each article title
- Wrapped title link in `<span class="article-title">` for DOM manipulation
- Added CSS for `.btn-edit` and `.title-edit-input` (ported from dashboard)
- Added `editTitle(articleId, btn)` JS function (ported from dashboard):
  - Replaces title span with text input
  - On Enter/blur: `PATCH /api/articles/${articleId}` with new title
  - On Escape: restores original title
- Added `handleAuthError()` helper for 401 redirects
