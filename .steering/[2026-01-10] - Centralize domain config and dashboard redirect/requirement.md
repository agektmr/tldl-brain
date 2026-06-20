# Requirement: Centralize Domain Config and Dashboard Redirect

## Objective
1. Make hardcoded domain origins in extension's `background.ts` configurable via `packages/shared/src/config.json`.
2. Implement build-time `manifest.json` generation from configuration.
3. Redirect logged-in users from the homepage to `/dashboard/` (session-based, without `rssToken` in URL).
4. Remove public token-based access to the dashboard for improved security.
