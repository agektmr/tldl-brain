# Design: Cleanup Job for Old Podcast Episodes

## Architecture
The cleanup job is implemented as a new script in the `@tldl/jobs` package.

### Components

#### 1. Cleanup Script (`packages/jobs/src/cleanup.ts`)
- Uses Firestore to query `daily_digests` collection.
- Filters by `createdAt < (now - 30 days)`.
- Iterates through results, deleting GCS files first, then Firestore records.

#### 2. Environment Configuration (`packages/jobs/src/lib/env.ts`)
- A new shared module to ensure environment variables (especially `FIRESTORE_EMULATOR_HOST`) are loaded *before* any other modules are imported.
- This prevents ESM import hoisting from initializing the Firestore client with incorrect settings.

#### 3. Deployment & Scheduling
- **Cloud Run Job**: Deployed as a Cloud Run Job named `tldl-cleanup`.
- **Cloud Scheduler**: A daily trigger at 03:00 UTC.
- **CI/CD**: Added to `cloudbuild.yaml` and `scripts/deploy.sh`.

## Data Model
- Queries the `daily_digests` collection.
- Uses `audioGcsPath` to identify files in the `podcasts/` bucket.

## Security & Permissions
- The job uses the same service account as the podcaster job, which already has permissions for Firestore and GCS.
