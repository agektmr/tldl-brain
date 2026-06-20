import { describe, it, expect, beforeEach } from 'vitest';
import { encrypt, decrypt, EncryptionError } from './crypto.js';

// Deterministic test key
const TEST_KEY = 'MDEyMzQ1Njc4OTAxMjM0NTY3ODkwMTIzNDU2Nzg5MDE='; // 32 bytes base64

describe('crypto', () => {
  beforeEach(() => {
    process.env.ENCRYPTION_KEY = TEST_KEY;
  });

  it('round-trips plaintext', () => {
    const blob = encrypt('hello-gemini-key');
    expect(blob.v).toBe(1);
    expect(decrypt(blob)).toBe('hello-gemini-key');
  });

  it('produces different ciphertext for the same plaintext (random IV)', () => {
    const a = encrypt('same');
    const b = encrypt('same');
    expect(a.ct).not.toBe(b.ct);
    expect(a.iv).not.toBe(b.iv);
  });

  it('throws EncryptionError on tampered ciphertext', () => {
    const blob = encrypt('hello');
    const tampered = { ...blob, ct: Buffer.from('nope').toString('base64') };
    expect(() => decrypt(tampered)).toThrow(EncryptionError);
  });

  it('throws EncryptionError on tampered auth tag', () => {
    const blob = encrypt('hello');
    const tampered = { ...blob, tag: Buffer.alloc(16, 0).toString('base64') };
    expect(() => decrypt(tampered)).toThrow(EncryptionError);
  });

  it('throws EncryptionError on unknown version', () => {
    const blob = encrypt('hello');
    expect(() => decrypt({ ...blob, v: 99 })).toThrow(EncryptionError);
  });

  it('throws EncryptionError when ENCRYPTION_KEY is missing', () => {
    delete process.env.ENCRYPTION_KEY;
    expect(() => encrypt('x')).toThrow(EncryptionError);
  });
});
