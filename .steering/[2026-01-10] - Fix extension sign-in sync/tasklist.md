# Tasklist: Fix Extension Sign-In Sync

## Completed Actions
- [x] Investigated extension authentication flow and identified root cause.
- [x] Created `packages/shared/src/config.json`.
- [x] Exported config from `packages/shared/src/index.ts`.
- [x] Created `/api/config` route in `packages/api/src/routes/config.ts`.
- [x] Registered config route in `packages/api/src/index.ts`.
- [x] Updated `index.html` to fetch extension ID.
- [x] Updated `signup.html` to fetch extension ID.
- [x] Built shared and api packages.

## Current State
- All code changes complete and builds pass.
- User has updated `config.json` with their extension ID.

## Pending Next Steps
- [x] Verify the full flow (sign in on web → extension recognizes session).
- [x] Restart API server to pick up new config.
