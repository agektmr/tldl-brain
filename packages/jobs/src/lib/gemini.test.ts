import { describe, it, expect } from 'vitest';
import { splitTextIntoChunks } from './gemini.js';

describe('splitTextIntoChunks', () => {
  describe('English text', () => {
    it('should return a single chunk for short text', () => {
      const text = 'Hello world.';
      const chunks = splitTextIntoChunks(text, 450);
      expect(chunks).toEqual(['Hello world.']);
    });

    it('should split on English sentence boundaries', () => {
      // Build a text that exceeds the byte limit with clear sentence boundaries
      const sentence1 = 'This is the first sentence about technology and innovation. ';
      const sentence2 = 'This is the second sentence about artificial intelligence. ';
      const sentence3 = 'This is the third sentence about machine learning and data. ';
      // Repeat to exceed limit
      const text = (sentence1 + sentence2 + sentence3).repeat(3);
      const chunks = splitTextIntoChunks(text, 200);

      expect(chunks.length).toBeGreaterThan(1);
      // Each chunk should end at a sentence boundary (ends with a period)
      for (const chunk of chunks.slice(0, -1)) {
        expect(chunk).toMatch(/[.!?]$/);
      }
    });

    it('should split on question marks and exclamation marks', () => {
      const text = 'Is this working? Yes it is! ' + 'Are we sure about that? Absolutely! '.repeat(10);
      const chunks = splitTextIntoChunks(text, 150);

      expect(chunks.length).toBeGreaterThan(1);
      for (const chunk of chunks.slice(0, -1)) {
        expect(chunk).toMatch(/[.!?]$/);
      }
    });

    it('should fall back to comma splits when no sentence boundary found early enough', () => {
      // A very long sentence with commas but no periods within the limit
      const text = 'One thing, another thing, a third thing, a fourth thing, ' +
        'a fifth thing, a sixth thing, a seventh thing, an eighth thing, ' +
        'a ninth thing, a tenth thing, an eleventh thing, and the last one.';
      const chunks = splitTextIntoChunks(text, 100);

      expect(chunks.length).toBeGreaterThan(1);
    });
  });

  describe('Japanese text', () => {
    it('should split on Japanese sentence-ending punctuation (。)', () => {
      // Each Japanese character is ~3 bytes in UTF-8
      const sentence1 = 'これはテクノロジーに関する最初の文です。';
      const sentence2 = '人工知能についての二番目の文です。';
      const sentence3 = '機械学習に関する三番目の文章です。';
      const text = sentence1 + sentence2 + sentence3;
      // Set limit low enough to force splitting but high enough to fit one sentence
      const chunks = splitTextIntoChunks(text, 130);

      expect(chunks.length).toBeGreaterThan(1);
      // Non-final chunks should end with 。
      for (const chunk of chunks.slice(0, -1)) {
        expect(chunk).toMatch(/。$/);
      }
    });

    it('should split on Japanese question marks (？)', () => {
      const text = 'これは本当ですか？はい、本当です。もう一つ質問があります？いいえ、ありません。';
      const chunks = splitTextIntoChunks(text, 80);

      expect(chunks.length).toBeGreaterThan(1);
      // Non-final chunks should end with Japanese punctuation
      for (const chunk of chunks.slice(0, -1)) {
        expect(chunk).toMatch(/[。？！]$/);
      }
    });

    it('should split on Japanese exclamation marks (！)', () => {
      const text = 'すごいですね！本当に素晴らしい技術です！これからも期待しています！最後の文章です。';
      const chunks = splitTextIntoChunks(text, 80);

      expect(chunks.length).toBeGreaterThan(1);
      for (const chunk of chunks.slice(0, -1)) {
        expect(chunk).toMatch(/[。？！]$/);
      }
    });

    it('should fall back to Japanese comma (、) when no sentence boundary found', () => {
      // One very long Japanese sentence with commas but no period until the very end
      const text = 'テクノロジー、人工知能、機械学習、データサイエンス、クラウドコンピューティング、' +
        'ブロックチェーン、量子コンピューティング、サイバーセキュリティ、ロボティクス、' +
        'そして最後にIoTについてお話しします。';
      const chunks = splitTextIntoChunks(text, 120);

      expect(chunks.length).toBeGreaterThan(1);
    });
  });

  describe('edge cases', () => {
    it('should handle empty string', () => {
      const chunks = splitTextIntoChunks('', 450);
      expect(chunks).toEqual([]);
    });

    it('should handle text exactly at the byte limit', () => {
      const text = 'a'.repeat(450);
      const chunks = splitTextIntoChunks(text, 450);
      expect(chunks).toEqual([text]);
    });

    it('should handle mixed English and Japanese text', () => {
      const text = 'Hello, this is a test. こんにちは、これはテストです。' +
        'More English text here. さらに日本語のテキストがあります。' +
        'Final English sentence. 最後の日本語の文です。';
      const chunks = splitTextIntoChunks(text, 100);

      expect(chunks.length).toBeGreaterThan(1);
      // All non-final chunks should end at a sentence boundary
      for (const chunk of chunks.slice(0, -1)) {
        expect(chunk).toMatch(/[.。？！!?]$/);
      }
    });
  });
});
