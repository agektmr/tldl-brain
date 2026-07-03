---
id: "010"
title: "Login With Passkey event listener duplication"
status: open
priority: low
labels:
  - passkey
  - webauthn
  - frontend
  - bug
created: 2026-06-29
modified: 2026-06-29
assignee: ""
---

## Description
Browser investigation found three click event listeners registered on the same button in Chrome DevTools.

## Root Cause
Unknown. Likely multiple component initializations or duplicate event registration.

## Acceptance Criteria
- [ ] Identify the cause of the duplicated listeners.
- [ ] Reduce to a single listener.

## Next Actions
- [ ] Locate the passkey login button component.
- [ ] Inspect event registration code.
- [ ] This is a low-priority side issue separate from Summarizer problems.

## Related
- `packages/server/src/pages/` (passkey-related pages)
- `packages/extension/` (check interaction with content scripts)
