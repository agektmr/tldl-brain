---
id: "005"
title: "Brain CLI end-to-end test"
status: closed
priority: medium
labels:
  - cli
  - testing
created: 2026-06-29
modified: 2026-06-29
assignee: ""
---

## Description
The Brain CLI (`packages/cli/src/cli.mjs`) is code-complete but has not been end-to-end tested. `add` with sync=true and `sources` output formatting need verification.

## Root Cause
Not yet tested.

## Acceptance Criteria
- [ ] Run an E2E test that `brain add <url>` with sync=true updates the DB (`sources`).
- [ ] Verify `brain sources` display formatting.
- [ ] Verify error handling.

## Next Actions
- [ ] Begin testing once #004 CLI auth 401 is resolved.
- [ ] Record test results in this issue.

## Related
- #004 CLI auth 401
- `packages/cli/src/cli.mjs`
