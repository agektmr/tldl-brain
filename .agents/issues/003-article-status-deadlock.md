---
id: "003"
title: "articles/user_articles status deadlock"
status: closed
priority: high
labels:
  - summarizer
  - firestore
  - status
  - deadlock
created: 2026-06-29
modified: 2026-06-29
assignee: ""
---

## Description
When the Summarizer fails mid-run, `articles` is updated to `failed`, but `user_articles` stays `pending`. On the next run, the Summarizer finds `user_articles.pending`, skips because `articles.failed`, and loops forever.

## Root Cause
Status updates for `articles` and `user_articles` are not transactionally coupled. Partial failures occur.

## Acceptance Criteria
- [ ] Update both `articles` and `user_articles` to `failed` on error in the Summarizer.
- [ ] Or add a retry count and unify both to `failed` after a threshold.
- [ ] Harden enough that the `reset-articles.mjs` emergency script is no longer needed.

## Next Actions
- [ ] Open `packages/jobs/src/summarizer.ts` and inspect status update logic.
- [ ] Implement transactional dual updates or add a retry-count field.
- [ ] Test the error path.

## Related
- `packages/jobs/dist/reset-articles.mjs` (emergency script)
- Log: `/tmp/summarizer-run14.log`

## Notes
- Adding a retry count to `user_articles` may require a schema change.
