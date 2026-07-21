---
id: "001"
title: "Summarizer spawn CWD fix"
status: closed
priority: high
labels:
  - summarizer
  - jobs
  - cloud-run-jobs
  - spawn
created: 2026-06-29
modified: 2026-06-29
assignee: ""
---

## Description
`/api/jobs/run` returns `202 Accepted`, but the Summarizer process does not actually start. It sometimes processes an empty `userArticles` list and exits with 0 items.

## Root Cause
`cloud-run-jobs.ts` `runLocalJob()` spawns the child process with `process.spawn('../jobs/dist/summarizer.js', ...)`, but the **CWD remains `packages/server/dist/`**, so the relative path fails to resolve.

Current workaround: Running `node summarizer.js` directly from the terminal works (`.env` loads fine via `lib/env.js`).

## Acceptance Criteria
- [ ] Explicitly pass `cwd: path.resolve(__dirname, '../../jobs/dist')` to the `spawn` in `cloud-run-jobs.ts`, or use an absolute path from the server side.
- [ ] Verify that `/api/jobs/run` actually triggers the Summarizer and processes articles.

## Next Actions
- [ ] Open `packages/server/src/lib/cloud-run-jobs.ts` and inspect the `runLocalJob()` spawn CWD.
- [ ] Apply the fix and rebuild.
- [ ] Start the server, hit `/api/jobs/run`, and check Summarizer logs.

## Related
- `.steering/[2026-01-12] - Fix Summarizer Job Production Issue/` (past related session)
- `working/sessions/live.md` (recent investigation log)
- Logs: `/tmp/server-restart15.log`, `/tmp/summarizer-run14.log`

## Notes
- Summarizer resides at `packages/jobs/dist/summarizer.js`.
- Server build output is at `packages/server/dist/`.
- `__dirname` should be `packages/server/dist/lib/`, so `../../jobs/dist` is reachable.
