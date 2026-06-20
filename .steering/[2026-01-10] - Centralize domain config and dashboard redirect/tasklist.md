# Tasklist: Centralize Domain Config and Dashboard Redirect

## Completed Actions
- [x] Added domain configurations to `packages/shared/src/config.json`.
- [x] Created `SharedConfig` interface in `packages/shared/src/types.ts`.
- [x] Created `manifest.template.json` in `packages/extension/public/`.
- [x] Implemented `generateManifest()` Vite plugin.
- [x] Updated `background.ts` to use centralized origin validation.
- [x] Added `packages/extension/public/manifest.json` to `.gitignore`.
- [x] Implemented `GET /dashboard/` with session auth.
- [x] Implemented homepage redirect to dashboard for logged-in users.
- [x] Removed public token-based dashboard routes.
- [x] Fixed infinite redirect loop between `/dashboard` and `/dashboard/`.
- [x] Verified build and test flows (24/24 tests passing).

## Current State
- Extension uses config for origin validation and manifest generation.
- Dashboard is secure and session-based.
- Homepage correctly redirects authenticated users.

## Pending Next Steps
- [x] Deploy and test in production environment.
- [ ] Consider updating `/add/:rssToken` to also support session-based auth (`/add/`).
- [ ] Consider updating `/transcript/:rssToken/:date` similarly.
