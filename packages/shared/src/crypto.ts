import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { EncryptedBlob } from './types.js';

export class EncryptionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EncryptionError';
  }
}

const CURRENT_VERSION = 1;
const ALGO = 'aes-256-gcm';
const IV_BYTES = 12;

function loadKey(): Buffer {
  const b64 = process.env.ENCRYPTION_KEY;
  if (!b64) {
    throw new EncryptionError('ENCRYPTION_KEY env var is not set');
  }
  const key = Buffer.from(b64, 'base64');
  if (key.length !== 32) {
    throw new EncryptionError('ENCRYPTION_KEY must decode to 32 bytes');
  }
  return key;
}

/**
 * Validates ENCRYPTION_KEY at startup. Throws a descriptive Error if the env
 * var is missing or does not decode to exactly 32 bytes. Call this once at
 * process startup so a misconfigured deployment fails fast rather than at the
 * first encrypt/decrypt call.
 */
export function validateEncryptionKey(): void {
  const b64 = process.env.ENCRYPTION_KEY;
  if (!b64) {
    throw new Error('ENCRYPTION_KEY env var is not set');
  }
  const key = Buffer.from(b64, 'base64');
  if (key.length !== 32) {
    throw new Error(`ENCRYPTION_KEY must decode to 32 bytes (got ${key.length})`);
  }
}

export function encrypt(plaintext: string): EncryptedBlob {
  const key = loadKey();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGO, key, iv);
  const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    v: CURRENT_VERSION,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ct: ct.toString('base64'),
  };
}

export function decrypt(blob: EncryptedBlob): string {
  if (blob.v !== CURRENT_VERSION) {
    throw new EncryptionError(`Unsupported encryption version: ${blob.v}`);
  }
  const key = loadKey();
  try {
    const iv = Buffer.from(blob.iv, 'base64');
    const tag = Buffer.from(blob.tag, 'base64');
    const ct = Buffer.from(blob.ct, 'base64');
    const decipher = createDecipheriv(ALGO, key, iv);
    decipher.setAuthTag(tag);
    const pt = Buffer.concat([decipher.update(ct), decipher.final()]);
    return pt.toString('utf8');
  } catch (err) {
    throw new EncryptionError('Decryption failed');
  }
}
