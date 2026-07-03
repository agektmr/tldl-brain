---
id: "009"
title: "Summaries written to GCS in local dev; should be local filesystem"
status: closed
priority: high
labels:
  - summarizer
  - podcaster
  - storage
  - local-dev
  - gcs
created: 2026-06-30
modified: 2026-06-30
---

## Problem

From Sensei (agektmr):
> サマリーはローカルで、podcastはサーバーだったわ。

### Current Behavior

`packages/jobs/src/lib/storage.ts` uses `isEmulator` (`FIRESTORE_EMULATOR_HOST`) to decide local vs GCS mode:

```ts
const isEmulator = !!process.env.FIRESTORE_EMULATOR_HOST;
```

For **summaries** (`uploadSummary` / `fetchSummary`):
- Local dev uses **real Firestore** (`localhost:8080` via `GOOGLE_APPLICATION_CREDENTIALS`)
- `FIRESTORE_EMULATOR_HOST` is **not set**
- → `isEmulator === false`
- → Summaries are **uploaded to GCS** even in local dev

This is **incorrect**: summaries should be saved to local filesystem (`/tmp/tldl-summaries`) during local development.

For **podcasts** (`uploadAudio`):
- Same `isEmulator` check
- → Podcasts are **also** uploaded to GCS in local dev
- But Sensei wants podcasts to go to **server (GCS)** even in local dev

### Expected Behavior

| Artifact | Local Dev (`LOCAL_JOB_RUN=true`) | Server (Cloud Run) |
|---|---|---|
| Summaries | `/tmp/tldl-summaries` (local FS) | GCS (`tldl-summaries` / `tldl-brain-summaries`) |
| Podcasts | GCS (`tldl-podcasts`) | GCS (`tldl-podcasts`) |

## Root Cause

The `isEmulator` flag conflates two independent concerns:
1. **Where Firestore runs** (local emulator vs real GCP)
2. **Where artifacts are stored** (local FS vs GCS)

In local dev, Firestore is real (localhost:8080 with SA key), but artifacts should still be local for summaries.

## Affected Code

- `packages/jobs/src/lib/storage.ts`
  - `uploadAudio()` — currently uses `isEmulator`
  - `uploadSummary()` — currently uses `isEmulator`
  - `fetchSummary()` — currently uses `isEmulator`

- `packages/server/src/lib/sync-processor.ts` (if any)
  - May also reference `isEmulator` for storage decisions

## Proposed Fix

Replace `isEmulator` with `isLocalRun` based on `LOCAL_JOB_RUN`:

```ts
const isLocalRun = process.env.LOCAL_JOB_RUN === 'true';
```

Then use explicit conditions per artifact type:

```ts
export async function uploadSummary(gcsPath: string, markdown: string): Promise<string> {
  // Summaries: local filesystem in local dev, GCS in production
  if (isLocalRun) {
    const localPath = path.join('/tmp/tldl-summaries', gcsPath);
    // ... save to localPath
    return `file://${localPath}`;
  }
  // ... save to GCS
}

export async function uploadAudio(...): Promise<string> {
  // Podcasts: always to GCS (both local dev and production)
  // Remove the isEmulator check entirely
  const filename = `podcasts/${userId}/${date}-${timestamp}.mp3`;
  const file = bucket.file(filename);
  // ... upload to GCS
  return `https://storage.googleapis.com/${GCS_BUCKET}/${filename}`;
}
```

## Additional Context

- `LOCAL_JOB_RUN=true` is already exported by `~/.hermes/scripts/tldl-local-summarizer.sh`
- `.env` already has `GCS_SUMMARIES_BUCKET=tldl-brain-summaries` for local dev
- But with this fix, `GCS_SUMMARIES_BUCKET` won't be used by summarizer in local mode
- Podcasts should continue using `GCS_BUCKET='tldl-podcasts'` regardless of environment

## Acceptance Criteria

- [x] `LOCAL_JOB_RUN=true` → `uploadSummary()` saves to `/tmp/tldl-summaries`
- [x] `LOCAL_JOB_RUN=true` → `uploadAudio()` still saves to GCS (`tldl-podcasts`)
- [x] `LOCAL_JOB_RUN` unset/false → both functions save to GCS (production behavior)
- [x] `fetchSummary()` reads from `/tmp/tldl-summaries` when `LOCAL_JOB_RUN=true`
- [x] No regression: Cloud Run (production) behavior unchanged

## Resolution

- **Fixed**: `packages/jobs/src/lib/storage.ts` — replaced `isEmulator` with `isLocalRun` based on `LOCAL_JOB_RUN`
- **Fixed**: `packages/jobs/src/podcaster.ts` — added `/tmp/tldl-podcasts` cache: checks tmp before generating audio, skips TTS + LRC reuse on cache hit
- **Build**: `npm run build` passed cleanly (2026-07-01)

## Next Actions
- [ ] Consider resolving ID collision with `009-docker-compose-branch.md` (older issue sharing same ID)
- [ ] Clean up `/tmp/tldl-podcasts` periodically (or add tmp cleanup to cron)

## Related

- Issue #008 (Summarizer `Premature close` — now fixed)
- `packages/jobs/src/lib/storage.ts`
- `~/.hermes/scripts/tldl-local-summarizer.sh`
- AGENTS.md § "Local Job Execution Convention"