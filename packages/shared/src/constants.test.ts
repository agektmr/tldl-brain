import { describe, it, expect } from 'vitest';
import {
  DEFAULT_PODCAST_CONFIG,
  SUMMARIZER_BATCH_LIMIT,
  MAX_PAGES_TO_SCRAPE,
  PODCAST_TITLE,
  PODCAST_AUTHOR,
  SUMMARIZATION_MODEL,
  SCRIPTING_MODEL,
  TTS_MODEL,
  GCS_BUCKET,
  TARGET_SCRIPT_WORDS_PER_ARTICLE,
  TARGET_SUMMARY_WORDS,
} from './constants.js';

describe('Constants', () => {
  describe('DEFAULT_PODCAST_CONFIG', () => {
    it('should have valid default time', () => {
      expect(DEFAULT_PODCAST_CONFIG.time).toBe('07:00');
      expect(DEFAULT_PODCAST_CONFIG.time).toMatch(/^\d{2}:\d{2}$/);
    });

    it('should have valid default timezone', () => {
      expect(DEFAULT_PODCAST_CONFIG.timezone).toBe('UTC');
    });

    it('should have valid default voice', () => {
      expect(DEFAULT_PODCAST_CONFIG.voice).toBe('Kore');
    });
  });

  describe('Batch Settings', () => {
    it('should have reasonable batch limit', () => {
      expect(SUMMARIZER_BATCH_LIMIT).toBe(50);
      expect(SUMMARIZER_BATCH_LIMIT).toBeGreaterThan(0);
      expect(SUMMARIZER_BATCH_LIMIT).toBeLessThanOrEqual(100);
    });

    it('should have reasonable max pages to scrape', () => {
      expect(MAX_PAGES_TO_SCRAPE).toBe(5);
      expect(MAX_PAGES_TO_SCRAPE).toBeGreaterThan(0);
      expect(MAX_PAGES_TO_SCRAPE).toBeLessThanOrEqual(10);
    });
  });

  describe('Podcast Metadata', () => {
    it('should have podcast title', () => {
      expect(PODCAST_TITLE).toBe('Your Daily Digest');
    });

    it('should have podcast author', () => {
      expect(PODCAST_AUTHOR).toBe('TLDL');
    });
  });

  describe('LLM Models', () => {
    it('should have valid model names', () => {
      expect(SUMMARIZATION_MODEL).toBe('gemini-flash-latest');
      expect(SCRIPTING_MODEL).toBe('gemini-flash-latest');
      expect(TTS_MODEL).toBe('gemini-3.1-flash-tts-preview');
    });
  });

  describe('GCS Settings', () => {
    it('should have valid bucket name', () => {
      expect(GCS_BUCKET).toBe('tldl-brain-podcasts');
    });
  });

  describe('Target Word Counts', () => {
    it('should have valid script word targets per article', () => {
      expect(TARGET_SCRIPT_WORDS_PER_ARTICLE.min).toBe(750);
      expect(TARGET_SCRIPT_WORDS_PER_ARTICLE.max).toBe(1000);
      expect(TARGET_SCRIPT_WORDS_PER_ARTICLE.min).toBeLessThan(TARGET_SCRIPT_WORDS_PER_ARTICLE.max);
    });

    it('should have valid summary word targets', () => {
      expect(TARGET_SUMMARY_WORDS.min).toBe(1000);
      expect(TARGET_SUMMARY_WORDS.max).toBe(1500);
      expect(TARGET_SUMMARY_WORDS.min).toBeLessThan(TARGET_SUMMARY_WORDS.max);
    });
  });
});
