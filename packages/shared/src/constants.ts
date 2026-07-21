// API Configuration
export const API_VERSION = 'v1';

// Default podcast settings
export const DEFAULT_PODCAST_CONFIG = {
  time: '07:00',
  timezone: 'UTC',
  voice: 'Kore' as const,
  language: 'en' as const,
};

// TTS voice configuration per language
export const LANGUAGE_TTS_CONFIG = {
  en: { languageCode: 'en-US', voiceName: 'Kore' },
  ja: { languageCode: 'ja-JP', voiceName: 'Aoede' },
} as const;

// Batch job limits
export const SUMMARIZER_BATCH_LIMIT = 50;
export const MAX_PAGES_TO_SCRAPE = 5;

// TLDL Brain job limits
export const WIKIFETCH_BATCH_LIMIT = 50;
export const WIKIBUILD_BATCH_LIMIT = 20;
// Rolling window for "what did the wiki learn" in podcastgen
export const PODCAST_LOOKBACK_HOURS = 24;
// Wiki extraction/merging uses the same Flash model as summarization
export const WIKI_MODEL = 'gemini-flash-latest';

// Podcast settings
export const PODCAST_TITLE = 'Your Daily Digest';
export const PODCAST_AUTHOR = 'TLDL';
export const PODCAST_DESCRIPTION = 'Your personalized daily news podcast';

// LLM settings
export const SUMMARIZATION_MODEL = 'gemini-flash-latest';
export const SCRIPTING_MODEL = 'gemini-flash-latest';
export const TTS_MODEL = 'gemini-3.1-flash-tts-preview';

// Target podcast length (per article)
// ~150 words = 1 minute of speech, so 750-1000 words = 5.0-7.0 minutes per article
export const TARGET_SUMMARY_WORDS = { min: 1000, max: 1500 };
// Script is now generated per-article, not total
export const TARGET_SCRIPT_WORDS_PER_ARTICLE = { min: 750, max: 1000 };

// TTS chunking limit (bytes)
// Gemini TTS has a limit, and we want ~1 minute chunks.
// ~1200 bytes is approx 1 minute in Japanese (3 bytes/char) or 1.5 mins in English.
export const MAX_TTS_CHUNK_BYTES = 1200;

// GCS paths
export const GCS_BUCKET = 'tldl-brain-podcasts';
export const GCS_SUMMARIES_BUCKET = process.env.GCS_SUMMARIES_BUCKET || 'tldl-brain-summaries';
export const GCS_PODCAST_PREFIX = 'podcasts';
export const GCS_RSS_PREFIX = 'feeds';
