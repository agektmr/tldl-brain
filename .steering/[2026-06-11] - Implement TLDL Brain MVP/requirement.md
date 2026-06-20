# Requirement

Implement the TLDL Brain MVP per devdocs/PRD.md and devdocs/PDD.md (as
finalized earlier today): storage abstraction, the three Brain jobs
(wikifetch, wikibuild, podcastgen), and the web layer (sources intake, wiki
browser, audio streaming, feed adaptation).

## Acceptance Criteria

- `pnpm typecheck` green across all packages.
- `pnpm test` green (including new tests for /add sources behavior,
  wiki-utils, and storage).
- Jobs follow PDD §4.4 concurrency/idempotency design.
- Local dev writes only to the `./wiki-dev` sandbox by default.
