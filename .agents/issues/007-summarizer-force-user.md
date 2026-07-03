---
id: "007"
title: "Summarizer FORCE_USER_ID productionization"
status: closed
priority: medium
labels:
  - summarizer
  - auth
  - force-user
created: 2026-06-29
modified: 2026-06-29
assignee: ""
---

## Description
`FORCE_USER_ID` environment variable lets you process articles for a specific user, but it needs to bridge with the real user ID auth flow (logged-in user's session cookie). For server-triggered jobs, `FORCE_USER_ID` is unnecessary because `userId` can come from the auth context.

## Root Cause
`FORCE_USER_ID` was introduced as a temporary local debugging shortcut.

## Acceptance Criteria
- [ ] Pass `userId` from auth context for server-triggered jobs.
- [ ] Decide whether to replace or remove `FORCE_USER_ID`.
- [ ] Keep local debugging ergonomics intact.

## Next Actions
- [ ] Inspect whether `cloud-run-jobs.ts` passes the auth context `userId` in the job payload.
- [ ] Update `summarizer.ts` to use payload `userId` when `FORCE_USER_ID` is absent.

## Related
- #001 Summarizer spawn CWD fix
- `packages/server/src/lib/cloud-run-jobs.ts`
- `packages/jobs/src/summarizer.ts`
