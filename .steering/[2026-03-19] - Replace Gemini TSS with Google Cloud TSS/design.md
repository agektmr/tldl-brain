# Gemini GenAI TTS Implementation Design

## Technical Structure
The current API uses `@google-cloud/text-to-speech` inside `packages/jobs/src/lib/gemini.ts`. The implementation will be replaced with the `@google/genai` SDK, which is already used for text generation.

### Changes:
1. `packages/jobs/src/lib/gemini.ts`
   - Remove `import * as textToSpeech` and `getTtsClient()`.
   - Update `generateAudio()` to use `ai.models.generateContent()` pointing to `TTS_MODEL`.
   - Update configuration to specify `responseModalities: ["AUDIO"]` and `speechConfig`.
   - Adjust chunking logic if Gemini allows longer chunks compared to standard Cloud TTS (450 bytes limit), otherwise keep chunking.
2. `packages/jobs/package.json`
   - Remove `@google-cloud/text-to-speech` dependency.
3. `packages/shared/src/constants.ts`
   - Verify `TTS_MODEL` use. No structural constant changes required besides matching the `languageCode` or `voiceName` variables for GenAI format vs standard Cloud TTS mapping, if applicable.
