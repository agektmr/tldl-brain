# Tasklist: Sync Session Token and Email-Based Authentication

## Completed Actions
- [x] Modified `packages/shared/src/types.ts` to make `email` required.
- [x] Updated `packages/api/src/routes/auth.ts` with email-based signup/login/logout.
- [x] Updated `packages/api/src/routes/users.ts` for legacy user creation.
- [x] Added `syncExtension()` to dashboard, add, and transcript routes.
- [x] Added "Log out" button and email display to headers.
- [x] Added "+ Add Article" button to dashboard.
- [x] Updated public HTML forms to use email.
- [x] Updated `baseUrl` calculation in `feed.ts`.
- [x] Updated `README.md` and `PDD.md`.
- [x] Deployed to Cloud Run.

## Current State
- Session token is synced with the extension.
- Authentication is now email-based.
- Logout functionality is available on all authenticated pages.
- Deployment to production is complete.

## Pending Next Steps
- [x] Verify the extension correctly handles the new session sync with email-based accounts.
- [x] Set up Cloud Scheduler for the updated jobs.
