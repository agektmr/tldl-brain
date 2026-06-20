# Design: Dynamic Podcast Duration and Deployment Fix

## Analysis
1. **Hardcoded Prompts**: The `generatePodcastScript` function in `packages/jobs/src/lib/gemini.ts` has hardcoded "4-5 minutes" strings that contradict the user-defined word count constants.
2. **TTS Chunking**: The 3-minute chunking observed by the user is likely caused by the `MAX_TTS_BYTES` constant (4000 bytes) in `gemini.ts`, which corresponds to ~3.3 minutes of Japanese speech.
3. **Word Count vs. Duration**: The current constants use "words" as a proxy for time, but this doesn't scale well across languages (especially Japanese) and is currently contradicted by hardcoded strings.

## Proposed Changes
1. **Dynamic Prompt Generation**: Replace hardcoded duration strings in `gemini.ts` with values calculated from the constants.
2. **Adjust MAX_TTS_BYTES**: Make the TTS chunking limit configurable or adjust it to match the desired 1-minute chunk size (~1200 bytes for Japanese, ~1000 characters for English).
3. **Refine Constants**: Ensure `TARGET_SUMMARY_WORDS` and `TARGET_SCRIPT_WORDS_PER_ARTICLE` are set to values that actually yield the desired durations.
4. **Build Process Verification**: Check if the Docker build process correctly picks up changes from the `shared` package.
