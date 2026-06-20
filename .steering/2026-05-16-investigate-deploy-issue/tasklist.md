# Tasklist: Investigate and Fix Deployment Issue

- [ ] Verify if `TARGET_SCRIPT_WORDS_PER_ARTICLE` change is actually applied in the deployed environment.
- [ ] Make duration strings dynamic in `packages/jobs/src/lib/gemini.ts`.
- [ ] Adjust `MAX_TTS_BYTES` to support 1-minute chunks.
- [ ] Fix the possibly swapped `TARGET_SUMMARY_WORDS` and `TARGET_SCRIPT_WORDS_PER_ARTICLE` constants.
- [ ] Test the script generation with the new constants.
- [ ] Verify the deployment script and Dockerfile builds.
