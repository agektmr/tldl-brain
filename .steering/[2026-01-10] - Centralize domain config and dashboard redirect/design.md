# Design: Centralized Domain Config and Secure Dashboard

## Technical Decisions

### 1. Build-Time Manifest Generation
- Introduced `manifest.template.json` with placeholders.
- Added a custom Vite plugin in `vite.config.ts` to inject values from `config.json` during the build process.
- This allows for dynamic configuration of `host_permissions` and other manifest fields based on the environment.

### 2. Origin Validation in Extension
- Refactored `background.ts` to use a centralized list of allowed origins and regex patterns from `config.json`.
- Implemented `isOriginAllowed()` to validate incoming messages from the web app.

### 3. Session-Based Dashboard
- Refactored the dashboard to rely solely on session cookies for authentication.
- Removed the `/:rssToken` parameter from dashboard URLs to prevent accidental token exposure.
- Implemented a redirect on the root route (`/`) to automatically send authenticated users to the dashboard.

### 4. Hono Routing Fixes
- Addressed redirect loops and 404 issues by standardizing on `/dashboard/` (with trailing slash) and ensuring Hono handlers correctly match the mounted path.

## Rationale
- Centralizing configuration reduces duplication and makes the project easier to deploy across different domains.
- Session-based dashboard access is more secure than token-based access, as it leverages standard HTTP-only cookies.
- Build-time manifest generation ensures the extension always has the correct permissions for the targeted API domain.
