# AGENTS.md — TLDL Brain Agent Rules

> Unified agent instructions for the TLDL Brain project (code, infra, operations).
> Hermes auto-loads this file when sessions run inside this project tree.
> **Comprehensive reference:** See `.agents/AGENTS.md` for full architecture, data models, and detailed docs.

## GCP Project Structure

| Role | Project ID | Project Number | Purpose |
|------|-----------|---------------|---------|
| **Primary** | `tldl-brain` | `171414722993` | Cloud Run API (`tldl-api`), Firestore, GCS buckets |

- **Firestore**: lives in `tldl-brain` project
- **GCS buckets**: all in `tldl-brain` — `tldl-brain-podcasts`, `tldl-brain-summaries`
- **Service Account**: `tldl-server@tldl-brain.iam.gserviceaccount.com`

## Local Development

### Server
```bash
cd ~/Development/tldl-brain
# Runs on :8080 with tsx watch (hot reload)
pnpm dev
```

- **NEVER run `gcloud deploy` locally** — deployment is handled separately.
- Local server uses **real Firestore** (not emulator) against `tldl-brain` project.
- Browser extension connects to `http://localhost:8080`.

### Local Batch Jobs
```bash
LOCAL_JOB_RUN=true pnpm --filter @tldl/jobs <job-name>
```

- `LOCAL_JOB_RUN=true` signals the job to persist artifacts to the local filesystem, **skip** GCS uploads, and use local paths for output references.
- `LOCAL_JOB_RUN` is unset in Cloud Run → jobs upload to GCS normally.

### CLI: Brain URL Ingestion
```bash
cd ~/Development/tldl-brain
pnpm brain add <url>
```
This triggers local sync: fetch → extract → wiki pages → Firestore index → social drafts.

## Cloud Run (tldl-api)

- **Service name**: `tldl-api`
- **Project**: `tldl-brain` (NOT `tldl-app`)
- **Environment variable**: `GOOGLE_CLOUD_PROJECT=tldl-brain`
- **Env var management**: Set environment variables **directly on the Cloud Run service** via Console or `gcloud run services update`, NOT via deploy flags. This ensures they survive any deploy method.

## Authentication

- **rssToken**: `9082f489-3bcb-468a-85db-6c2882974cab`
- **API calls**: Use `Authorization: Bearer <rssToken>` header for `/add?sync=true`
- **Preferred**: Use `pnpm brain add <url>` CLI instead of raw curl.

## Related Paths

- **Wiki data root** (separate repo): `~/Documents/hermes-data/Agent/`
- **Hermes sessions / live.md**: `~/Documents/hermes-data/.agents/sessions/`

## Dev Docs

All project documentation lives under `.agents/`. Operational knowledge that both Pinoko (Hermes) and code-modifying agents need:

| File | Topic |
|------|-------|
| `.agents/architecture-design.md` | アーキテクチャ全体設計 |
| `.agents/pdd.md` | Product Design Document |
| `.agents/prd.md` | Product Requirements Document |
| `.agents/gemini-auth.md` | Gemini API 認証アーキテクチャ |
| `.agents/superpowers/` | 機能レベルの計画 (`plans/`) と仕様 (`specs/`) |
| `.agents/logs/` | 過去の steering セッションログ（日付順） |