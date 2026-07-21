---
id: "006"
title: "Reset-articles script productionization"
status: closed
priority: medium
labels:
  - summarizer
  - tooling
  - dead-code
created: 2026-06-29
modified: 2026-06-29
assignee: ""
---

## Description
`packages/jobs/dist/reset-articles.mjs` exists as an emergency script but is stranded in `dist/` without source control or build pipeline integration.

## Root Cause
Quickly dropped into `dist/` as a temporary fix for deadlock (#003).

## Acceptance Criteria
- [ ] TypeScript-ify to `packages/jobs/src/reset-articles.ts`.
- [ ] Integrate into the build pipeline (tsconfig / package.json scripts).
- [ ] Consider merging its function into `packages/jobs/` utils or a CLI tool.

## Next Actions
- [ ] Read the current `reset-articles.mjs` and port it to TypeScript.
- [ ] Add to the build pipeline.
- [ ] Remove the orphaned `.mjs` from `dist/`.

## Related
- #003 articles/user_articles status deadlock
- `packages/jobs/dist/reset-articles.mjs`

## Notes
- Once #003 is fully resolved, this script itself may become unnecessary.
