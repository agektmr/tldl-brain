---
id: "009"
title: "Docker Compose branch reference fix"
status: open
priority: low
labels:
  - docker
  - devcontainer
created: 2026-06-29
modified: 2026-06-29
assignee: ""
---

## Description
`.env.example` references `BRANCH=develop`. The main branch name may have changed.

## Root Cause
Not updated after branch name changes.

## Acceptance Criteria
- [ ] Update `.env.example` `BRANCH` value to the correct branch name.
- [ ] Check `.devcontainer/devcontainer.json` for branch references too.

## Next Actions
- [ ] Check the remote repository default branch name.
- [ ] Fix `.env.example`.

## Related
- `.env.example`
- `.devcontainer/devcontainer.json`
