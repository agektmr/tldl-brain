import { describe, it, expect } from 'vitest';
import { classifyGeminiError } from './gemini-errors.js';

describe('classifyGeminiError', () => {
  it('classifies 401/403/API_KEY_INVALID as gemini_key_invalid', () => {
    expect(classifyGeminiError({ status: 401 }).type).toBe('gemini_key_invalid');
    expect(classifyGeminiError({ status: 403 }).type).toBe('gemini_key_invalid');
    expect(classifyGeminiError(new Error('API_KEY_INVALID')).type).toBe('gemini_key_invalid');
  });

  it('classifies 429 as quota_exceeded', () => {
    expect(classifyGeminiError({ status: 429 }).type).toBe('quota_exceeded');
    expect(classifyGeminiError(new Error('RESOURCE_EXHAUSTED')).type).toBe('quota_exceeded');
  });

  it('classifies 5xx/network as transient', () => {
    expect(classifyGeminiError({ status: 500 }).transient).toBe(true);
    expect(classifyGeminiError({ status: 503 }).transient).toBe(true);
    expect(classifyGeminiError(new Error('ETIMEDOUT')).transient).toBe(true);
  });

  it('falls back to generic_error', () => {
    expect(classifyGeminiError(new Error('weird')).type).toBe('generic_error');
  });
});
