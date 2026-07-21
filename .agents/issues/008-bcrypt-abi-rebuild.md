---
id: "008"
title: "bcrypt.node ABI mismatch on server restart"
status: closed
priority: medium
labels:
  - server
  - bcrypt
  - native-module
created: 2026-06-29
modified: 2026-06-29
assignee: ""
---

## Description
After server restart or `pnpm install`, running `server/dist` crashes with bcrypt native module ABI mismatch.

## Root Cause
The bcrypt native binary's ABI does not match the Node.js ABI. `pnpm install` may not rebuild it, or an old binary persists.

## Acceptance Criteria
- [ ] Investigate whether `pnpm server build` reliably rebuilds native modules.
- [ ] Or add a `rebuild:bcrypt` script to `package.json`.
- [ ] Verify the server no longer crashes after restart.

## Next Actions
- [ ] Check if `pnpm server build` rebuilds bcrypt.
- [ ] Inspect `packages/server/package.json` scripts.
- [ ] Consider adding `node-gyp rebuild` to postinstall if needed.

## Related
- `packages/server/package.json`
- `working/sessions/live.md`

## Resolution
Not applicable. bcrypt is not present anywhere in the tldl-brain codebase (not in any package.json, source file, or lockfile). Auth uses rssToken (UUID) — no password hashing needed. Stale carry-over from tldl-app.
