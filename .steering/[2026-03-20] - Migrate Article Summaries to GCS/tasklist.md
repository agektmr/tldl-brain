# Task List: Migrate Article Summaries to GCS

## Status: Complete

- [x] **Step 1**: Shared types & constants
  - Added `summaryUrl`, `summaryGcsPath` to `Article` interface in `types.ts`
  - Added `summaryUrl` to `ArticleListResponse`
  - Added `GCS_SUMMARIES_BUCKET` to `constants.ts`
  - Added `generateSlug()` and `summaryGcsPath()` to `url-utils.ts`

- [x] **Step 2**: Storage layer
  - Added `summariesBucket`, `uploadSummary()`, `fetchSummary()` to `packages/jobs/src/lib/storage.ts`

- [x] **Step 3**: Summarizer job
  - Uploads summary markdown (title + source link + content) to GCS
  - Stores `summaryUrl` and `summaryGcsPath` instead of inline `summary`
  - Added second pass to migrate existing inline-summarized articles

- [x] **Step 4**: Podcaster job
  - Fetches summary from GCS via `fetchSummary()` when `summaryGcsPath` exists
  - Falls back to inline `summary`

- [x] **Step 5**: Dashboard — link to summaryUrl instead of inline expandable

- [x] **Step 6**: Transcript page — summary links + podcast script section

- [x] **Step 7**: RSS feed — show notes link to transcript page

- [x] **Step 8**: Articles page — link to summaryUrl instead of inline expandable

- [x] **Step 9**: API articles endpoint — include `summaryUrl` in response

## Files Modified

| File | Change |
|------|--------|
| `packages/shared/src/types.ts` | Added `summaryUrl`, `summaryGcsPath` to Article; `summaryUrl` to ArticleListResponse |
| `packages/shared/src/constants.ts` | Added `GCS_SUMMARIES_BUCKET` |
| `packages/shared/src/url-utils.ts` | Added `generateSlug()`, `summaryGcsPath()` |
| `packages/jobs/src/lib/storage.ts` | Added `uploadSummary()`, `fetchSummary()` |
| `packages/jobs/src/summarizer.ts` | Upload to GCS, second pass migration |
| `packages/jobs/src/podcaster.ts` | Fetch summary from GCS |
| `packages/api/src/routes/dashboard.ts` | Link to summary instead of inline |
| `packages/api/src/routes/transcript.ts` | Summary links + script section |
| `packages/api/src/routes/feed.ts` | Show notes link to transcript |
| `packages/api/src/routes/articles-page.ts` | Link to summary instead of inline |
| `packages/api/src/routes/articles.ts` | Include `summaryUrl` in GET response |

## Verification

- [x] `pnpm typecheck` — shared, api, jobs all pass
- [x] `pnpm test` (articles.test.ts) — 9/9 pass
- [ ] Local integration test with emulator (manual)
- [ ] Production deployment
