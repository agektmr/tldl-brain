---
id: "017"
title: "brain add duplicate silent success"
status: open
priority: medium
labels: [cli, api, ux, duplicate-handling]
created: 2026-06-29
modified: 2026-06-29
assignee: ""
---

## Description

When `brain add <url>` is called with a URL that already exists in the `sources` collection, the server returns HTTP 200 with `success: true`, causing the CLI to print `✅ Sync complete!` without any details. However, no actual sync processing occurs for duplicates — the `processSync()` function is never invoked for existing sources.

This leads to a confusing UX where the user believes the article was successfully processed into wiki pages and social drafts, but nothing was actually generated.

## Root Cause

1. **Server (`packages/server/src/pages/add.tsx`)**: For existing sources, the handler returns:
   - `{ success: true, message: 'Article already saved' }` (200 OK) for non-failed existing docs
   - `{ success: true, message: 'Article re-queued' }` (200 OK) for previously failed docs that are re-queued
   
   Neither path invokes `processSync()` when `?sync=true` is present.

2. **CLI (`packages/cli/src/cli.mjs`)**: The `cmdAdd()` function checks `if (data.success)` first and prints `✅ Sync complete!` unconditionally. The `else if (data.message === 'Article already saved')` branch is unreachable because `data.success` is `true`.

## Acceptance Criteria

- [ ] Server returns a non-2xx status (e.g., 409 Conflict) or at least `success: false` for duplicate/re-queued sources so clients can distinguish them from actual sync completions
- [ ] CLI handles duplicate responses gracefully and prints an informative message (e.g., `ℹ️ Article already saved`) instead of `✅ Sync complete!` or `❌ Failed`
- [ ] For re-queued failed sources, clarify design intent: should `?sync=true` trigger immediate `processSync()` or just re-queue for background jobs?

## Next Actions

- [ ] Modify `packages/server/src/pages/add.tsx` to return `success: false` (or 409 status) for duplicate/re-queued sources
- [ ] Modify `packages/cli/src/cli.mjs` to support `ignoreStatus` or otherwise catch 409 responses gracefully in `cmdAdd`
- [ ] Decide if re-queuing a failed source with `?sync=true` should also call `processSync()` immediately

## Related

- `packages/server/src/pages/add.tsx` — duplicate handling logic
- `packages/cli/src/cli.mjs` — `cmdAdd()` response handling
- `~/.hermes/skills/software-development/tldl-brain-cli/SKILL.md` — newly created skill documenting this pitfall

## Notes

Current workaround: if `brain add` outputs only `✅ Sync complete!` with no `raw: / concepts: / entities:` details, the source was likely a duplicate. Verify with:

```bash
brain status
brain sources --status processed
```

To force re-processing, manually delete the existing `sources` document from Firestore (deduplication is by `urlHash`).
