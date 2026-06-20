# Session Log: 2026-05-16 - Investigate and Fix Deployment Issue

## Session Objective
Investigate why changes to `packages/shared/src/constants.ts` were not reflected in the deployed podcast generator and fix the duration/chunking issues.

## Actions Taken
- **Modified** `packages/shared/src/constants.ts`:
    - Updated `TARGET_SUMMARY_WORDS` to 1000-1500 words.
    - Updated `TARGET_SCRIPT_WORDS_PER_ARTICLE` to 750-1000 words (5-7 mins).
    - Added `MAX_TTS_CHUNK_BYTES = 1200` to target 1-minute audio chunks.
- **Modified** `packages/jobs/src/lib/gemini.ts`:
    - Imported new constants.
    - Updated `summarizeArticle` prompt to use `TARGET_SUMMARY_WORDS`.
    - Updated `generatePodcastScript` to calculate and inject dynamic duration strings into the prompt.
    - Updated `generateAudio` to use `MAX_TTS_CHUNK_BYTES` for splitting.
- **Modified** `packages/server/Dockerfile` and `packages/jobs/Dockerfile`:
    - Added `NODE_OPTIONS="--max-old-space-size=4096"` to build commands to fix the "JavaScript heap out of memory" error during `tsc`.

## Current State
- [x] Investigation complete.
- [x] Fixes applied to `shared` and `jobs` packages.
- [x] Build verified via `tsc --noEmit`.

## Next Steps
- The user should deploy the changes using `./scripts/deploy.sh`.
- Monitor the logs of the next podcast run to verify the prompt strings and chunk sizes.
