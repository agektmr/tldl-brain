---
id: "002"
title: "Chrome version pinning for Puppeteer"
status: open
priority: medium
labels:
  - summarizer
  - puppeteer
  - chrome
created: 2026-06-29
modified: 2026-06-29
assignee: ""
---

## Description
The Summarizer's Puppeteer requires Chrome (ver. 143.0.7499.169). Reinstalling may pull a different version (`150.x`).

## Root Cause
Installed Chrome version and Puppeteer version can diverge. `package.json` specifies `puppeteer 24.6`.

## Acceptance Criteria
- [ ] Add a mechanism to pin `PUPPETEER_EXECUTABLE_PATH` in `.env`, `package.json`, or `puppeteer.config.js`.
- [ ] Alternatively, configure `package.json` `postinstall` to install a specific Chrome version.

## Next Actions
- [ ] Decide the Puppeteer browser management policy (use system Chrome vs. pin a specific version).
- [ ] Add the configuration and verify.

## Related
- `packages/jobs/` (where Puppeteer is used)
- `working/sessions/live.md`

## Notes
- Manual install works: `npx puppeteer browsers install chrome@143.0.7499.169`.
