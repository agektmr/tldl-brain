---
id: "011"
title: "tcsetattr ioctl warning after script execution"
status: open
priority: low
labels:
  - terminal
  - warning
  - nodejs
created: 2026-06-29
modified: 2026-06-29
assignee: ""
---

## Description
After scripts finish, a `tcsetattr: Inappropriate ioctl for device` warning appears.

## Root Cause
Background process stdout/stderr attempts to change terminal settings and fails. Does not affect execution.

## Acceptance Criteria
- [ ] Properly handle stdout/stderr so the warning no longer appears.
- [ ] Or add it to an ignore list as a harmless warning.

## Next Actions
- [ ] Identify the process emitting the warning.
- [ ] If the source is unclear, add to the ignore list.

## Related
- `working/sessions/live.md`
