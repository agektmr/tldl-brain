# RSS Feed Feature - Task List

## Session Objective
Implement RSS feed feature: users subscribe to feeds, entries are fetched every 6 hours, displayed chronologically on the dashboard, and can be added to the summarization pipeline.

## Actions Taken
- Added `RssFeed`, `UserRssFeed`, `RssFeedEntry` types to `@tldl/shared`
- Created `rss-parser.ts` in shared package (supports RSS 2.0, Atom, RDF)
- Added `fast-xml-parser` dependency to shared package
- Added Firestore collections (`rss_feeds`, `user_rss_feeds`, `rss_feed_entries`) to API and Jobs
- Created `rss.ts` API routes (list/add/delete feeds, list entries, add entry to articles)
- Rewrote `dashboard.ts` with sidebar navigation (hamburger menu on mobile, 4 sections)
- Created `rss-fetcher.ts` Cloud Run Job (runs every 6 hours)
- Updated `cloudbuild.yaml` with RSS fetcher deployment step

## Current State
- **Finished**: All implementation complete
- **Pending**: Manual testing, deployment

## Next Steps
- Deploy Firestore indexes: `firebase deploy --only firestore:indexes`
- Create Cloud Run Job: `gcloud run jobs create tldl-rss-fetcher --image=gcr.io/tldl-app/tldl-jobs:latest --region=us-central1`
- Create Cloud Scheduler:
  ```
  gcloud scheduler jobs create http tldl-rss-fetcher-schedule \
    --schedule="0 */6 * * *" \
    --uri="https://us-central1-run.googleapis.com/apis/run.googleapis.com/v1/namespaces/tldl-app/jobs/tldl-rss-fetcher:run" \
    --http-method=POST \
    --location=us-central1 \
    --oauth-service-account-email=871588462214-compute@developer.gserviceaccount.com
  ```
