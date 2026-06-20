# Design — Decisions (confirmed with Eiji)

1. **Source intake**: `POST /add` only in MVP. `rss-fetcher` is NOT wired into
   `sources` (kept in tree for a future selective-promotion flow). Source
   status flow: `queued → fetched → processed` (or `failed`).
2. **SCHEMA.md**: Content "おまかせ" → surveyed the live wiki
   (`~/Documents/hermes-data/Agent`): majority dialect is
   `type/key/status/tags`; 11 concept files use a `title/sources` variant; no
   `created/updated` anywhere. Schema codifies the majority dialect + adds
   `created/updated/sources/aliases/confidence/contested`; legacy variants are
   accepted on read and normalized on next write (no bulk migration). H1 is
   the page title (no `title:` frontmatter). Tag taxonomy fixed; new tags are
   proposed via `log.md`, never invented. Source of truth:
   `packages/jobs/assets/SCHEMA.md`, synced to `/wiki/SCHEMA.md` at job start
   via `schema_version`.
3. **Entity aliasing**: resolution slug → aliases; `wikiPages` doc ID is
   composite `{type}--{slug}`; newly discovered aliases appended on merge.
4. **comparisons/ & queries/**: both deferred post-MVP (manual editing only;
   jobs write entities/concepts only).
5. **Concurrency/idempotency** (PDD §4.4): Firestore is the coordination
   plane; jobRuns lease (transaction) prevents same-job overlap (`"skipped"`
   status added); GCS atomic-on-close means no partial reads;
   `metadata-cache-ttl-secs=0`; wikibuild idempotent via "source ID already in
   page sources → skip". Fixed duplicate `mountOptions` YAML key.
6. **Small fixes**: podcast timing inherits tldl-app's per-user
   `podcastConfig.time` + `timezone` (hourly trigger + match); episodes kept
   forever (cleanup.ts retired for Brain); local dev `WIKI_PATH` defaults to
   git-ignored `./wiki-dev` sandbox, live wiki opt-in; episode length
   intentionally uncapped (Eiji's choice); `jobRuns.logs[]` →
   `errorSummary` + Cloud Logging; `index.md` generated from Firestore, not
   FUSE readdir.
7. **Docs**: Architecture Design.md rewritten for Brain. AGENTS.md kept
   current-state accurate (api→server, Gemini TTS not WaveNet, route map,
   file trees) + "transformation in progress" banner pointing to devdocs.
