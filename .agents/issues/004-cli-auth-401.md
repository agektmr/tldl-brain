---
id: "004"
title: "CLI auth 401 Invalid token"
status: closed
priority: high
labels:
  - cli
  - auth
  - firestore
  - rssToken
created: 2026-06-29
modified: 2026-06-29
assignee: ""
---

## Description
The Brain CLI (`packages/cli/src/cli.mjs`) receives 401 when sending its Bearer Token (`rssToken`).

## Root Cause
The Firestore `users` document contains an `rssToken` field, but `authMiddleware` `where('rssToken', '==', token)` fails to match.

Hypotheses:
1. Leading or trailing spaces in the `rssToken` value.
2. Different default Firestore project IDs between server (`tldl-app`) and jobs (`tldl-brain`).

## Acceptance Criteria
- [ ] Resolve the 401 from the CLI Bearer token.
- [ ] Verify `brain add <url>`, `brain status`, and `brain run` work correctly.

## Next Actions
- [ ] Inspect `server/src/lib/firestore.ts` `projectId` guarantee (confirm `.env` `GOOGLE_CLOUD_PROJECT` is read).
- [ ] Debug `rssToken` matching in `authMiddleware` (add logs).
- [ ] Or create a dedicated CLI session token in the `sessions` collection as a sidestep.

## Related
- `packages/cli/src/cli.mjs`
- `packages/server/src/lib/auth.ts`
- `packages/server/src/lib/firestore.ts`
- `working/sessions/live.md`

## Notes
- The CLI's `rssToken` is stored in `config.json`.
