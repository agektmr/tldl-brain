# Session Objective
The goal is to replace the current standard Google Cloud Text-to-Speech (TTS) implementation with the new Gemini GenAI TTS model feature for generating podcast audio.

# Actions Taken
- Investigated the current TTS implementation in `packages/jobs/src/lib/gemini.ts` and `packages/shared/src/constants.ts`.
- Found that standard `@google-cloud/text-to-speech` is currently being used, utilizing `Wavenet` voices.
- Researched Gemini 2.5 TTS models and integration with the `@google/genai` JS SDK.
- Created planning documents in `/devdocs` and `/.steering`.

# Current State
- Planning phase. Verified that `packages/shared/src/constants.ts` already includes a `TTS_MODEL = 'gemini-2.5-flash-preview-tts'` constant, which is currently unused.
- Verified how to structure the GenAI SDK call to generate audio.

# Next Steps
- Request user approval for the technical approach.
- Perform the code swap by refactoring `generateAudio` in `gemini.ts` to use `ai.models.generateContent` with the TTS model.
- Test the output generation to ensure audio buffers are properly returned and concatenated.
