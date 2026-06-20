# Tasklist

- [x] Shared: WikiStorage abstraction (`@tldl/shared/storage` subpath),
      wiki-utils (frontmatter/slug/wikilinks), Brain types, constants
- [x] Jobs: lease helper (job_locks), SCHEMA.md sync, gemini-wiki functions
- [x] Jobs: wikifetch.ts
- [x] Jobs: wikibuild.ts (idempotent, legacy-page safe, index.md from Firestore)
- [x] Jobs: podcastgen.ts (briefing script + TTS + wiki-relative paths)
- [x] Server: /add → sources, /api/sources, /wiki browser, /audio Range
      streaming, feed merge (brain + legacy)
- [x] Wiring: package scripts, Firestore indexes, .env.example, .gitignore
- [x] Tests: add.test.ts rewritten for sources; new wiki-utils.test.ts and
      storage.test.ts; fixed 3 pre-existing failures; all green
- [x] `pnpm typecheck` green (4 packages), `pnpm test` green (121 tests)
- [x] AGENTS.md synced with implemented state

## Remaining (deployment phase)
- [ ] Cloud Run job definitions + Scheduler triggers (wikifetch :00,
      wikibuild :15, podcastgen :30 hourly)
- [ ] GCS FUSE volume mounts (server read-only, jobs read-write)
- [ ] Dashboard/sidebar integration for sources + wiki
- [ ] Wiki/sources page CSS
- [ ] E2E smoke test with emulator + Gemini key
