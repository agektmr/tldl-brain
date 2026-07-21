# Per-User Gemini API Key Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every Gemini call (summarization, scripting, TTS) is billed to the user's own API key, with keys encrypted at rest; missing/invalid keys surface via an in-app notification feed instead of silent failures.

**Architecture:** Shared `crypto` module (AES-256-GCM) lets the server validate-and-encrypt a user-supplied key on save. Jobs decrypt the stored blob on every run. A new `user_notifications` collection + small helper with 6h dedup makes job/API errors visible in the dashboard. The global `GEMINI_API_KEY` env var is removed from all runtime paths; a new `ENCRYPTION_KEY` env var is added.

**Tech Stack:** TypeScript, Node's built-in `node:crypto`, Hono, Firestore (`@google-cloud/firestore`), `@google/genai`, vitest.

**Spec:** `docs/superpowers/specs/2026-04-19-per-user-gemini-api-key-design.md`

---

## Phase 1 — Shared foundation

### Task 1: Add `EncryptedBlob` type and crypto module

**Files:**
- Modify: `packages/shared/src/types.ts` (append new interface)
- Create: `packages/shared/src/crypto.ts`
- Create: `packages/shared/src/crypto.test.ts`
- Modify: `packages/shared/src/index.ts` (export the new module)

- [ ] **Step 1: Add `EncryptedBlob` type**

Append to `packages/shared/src/types.ts`:

```typescript
// Encrypted value produced by packages/shared/src/crypto.ts
export interface EncryptedBlob {
  v: number;   // Encryption key version (starts at 1)
  iv: string;  // Base64-encoded 12-byte IV
  tag: string; // Base64-encoded 16-byte GCM auth tag
  ct: string;  // Base64-encoded ciphertext
}
```

- [ ] **Step 2: Write failing tests**

Create `packages/shared/src/crypto.test.ts`:

```typescript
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
```

- [ ] **Step 3: Run tests to verify failure**

Run: `pnpm --filter @tldl/shared test crypto`
Expected: FAIL — module `./crypto.js` not found.

- [ ] **Step 4: Implement the module**

Create `packages/shared/src/crypto.ts`:

```typescript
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
```

- [ ] **Step 5: Export from the package barrel**

Edit `packages/shared/src/index.ts` — add one line:

```typescript
export * from './crypto.js';
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `pnpm --filter @tldl/shared test crypto`
Expected: PASS — all six tests pass.

- [ ] **Step 7: Commit**

```bash
git add packages/shared/src/crypto.ts packages/shared/src/crypto.test.ts packages/shared/src/types.ts packages/shared/src/index.ts
git commit -m "feat(shared): add AES-256-GCM encryption module"
```

---

### Task 2: Add `UserNotification` type + `createNotification` helper

**Files:**
- Modify: `packages/shared/src/types.ts` (append notification types)
- Create: `packages/shared/src/notifications.ts`
- Create: `packages/shared/src/notifications.test.ts`
- Modify: `packages/shared/src/index.ts`
- Modify: `packages/shared/package.json` (add `@google-cloud/firestore` dep)

- [ ] **Step 1: Add the notification types**

Append to `packages/shared/src/types.ts`:

```typescript
export type NotificationType =
  | 'gemini_key_missing'
  | 'gemini_key_invalid'
  | 'summarization_failed'
  | 'podcast_failed'
  | 'tts_failed'
  | 'quota_exceeded'
  | 'generic_error';

export type NotificationSeverity = 'info' | 'warning' | 'error';

// Firestore document: /user_notifications/{id}
export interface UserNotification {
  id: string;
  userId: string;
  type: NotificationType;
  severity: NotificationSeverity;
  message: string;
  context?: Record<string, string>;
  createdAt: Date;
  readAt?: Date;
}
```

- [ ] **Step 2: Add Firestore dependency to shared**

Edit `packages/shared/package.json`:

```json
{
  "dependencies": {
    "@google-cloud/firestore": "^7.10.0",
    "fast-xml-parser": "^5.3.6"
  }
}
```

Run: `pnpm install`
Expected: `@google-cloud/firestore` added to `packages/shared/node_modules`.

- [ ] **Step 3: Write failing tests**

Create `packages/shared/src/notifications.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createNotification, NOTIFICATION_DEDUP_WINDOW_MS } from './notifications.js';

describe('createNotification', () => {
  let addMock: ReturnType<typeof vi.fn>;
  let updateMock: ReturnType<typeof vi.fn>;
  let getMock: ReturnType<typeof vi.fn>;
  let collectionMock: any;
  let dbMock: any;

  beforeEach(() => {
    addMock = vi.fn().mockResolvedValue({ id: 'new-id' });
    updateMock = vi.fn().mockResolvedValue(undefined);
    getMock = vi.fn().mockResolvedValue({ empty: true, docs: [] });

    collectionMock = {
      add: addMock,
      doc: vi.fn((id: string) => ({ update: updateMock })),
      where: vi.fn(() => collectionMock),
      orderBy: vi.fn(() => collectionMock),
      limit: vi.fn(() => collectionMock),
      get: getMock,
    };
    dbMock = { collection: vi.fn(() => collectionMock) };
  });

  it('creates a new notification when no recent unread of same type exists', async () => {
    await createNotification(dbMock, 'user-1', 'gemini_key_missing', 'msg');
    expect(addMock).toHaveBeenCalledOnce();
    const arg = addMock.mock.calls[0][0];
    expect(arg.userId).toBe('user-1');
    expect(arg.type).toBe('gemini_key_missing');
    expect(arg.severity).toBe('warning');
    expect(arg.message).toBe('msg');
  });

  it('updates createdAt in place when unread notification of same type exists within dedup window', async () => {
    getMock.mockResolvedValueOnce({
      empty: false,
      docs: [{ id: 'existing-id', ref: { update: updateMock } }],
    });
    await createNotification(dbMock, 'user-1', 'gemini_key_missing', 'msg');
    expect(addMock).not.toHaveBeenCalled();
    expect(updateMock).toHaveBeenCalledOnce();
    const update = updateMock.mock.calls[0][0];
    expect(update).toHaveProperty('createdAt');
  });

  it('uses the specified severity', async () => {
    await createNotification(dbMock, 'u', 'summarization_failed', 'x', { severity: 'error' });
    const arg = addMock.mock.calls[0][0];
    expect(arg.severity).toBe('error');
  });

  it('dedup window is 6 hours', () => {
    expect(NOTIFICATION_DEDUP_WINDOW_MS).toBe(6 * 60 * 60 * 1000);
  });
});
```

- [ ] **Step 4: Run tests to verify failure**

Run: `pnpm --filter @tldl/shared test notifications`
Expected: FAIL — module not found.

- [ ] **Step 5: Implement `createNotification`**

Create `packages/shared/src/notifications.ts`:

```typescript
import type { Firestore } from '@google-cloud/firestore';
import type { NotificationType, NotificationSeverity, UserNotification } from './types.js';

export const NOTIFICATION_DEDUP_WINDOW_MS = 6 * 60 * 60 * 1000; // 6 hours

const DEFAULT_SEVERITY: Record<NotificationType, NotificationSeverity> = {
  gemini_key_missing: 'warning',
  gemini_key_invalid: 'error',
  summarization_failed: 'error',
  podcast_failed: 'error',
  tts_failed: 'error',
  quota_exceeded: 'warning',
  generic_error: 'error',
};

export interface CreateNotificationOptions {
  severity?: NotificationSeverity;
  context?: Record<string, string>;
}

/**
 * Create a UserNotification, or update `createdAt` on an existing unread
 * notification of the same type within the dedup window.
 */
export async function createNotification(
  db: Firestore,
  userId: string,
  type: NotificationType,
  message: string,
  options: CreateNotificationOptions = {}
): Promise<void> {
  const now = new Date();
  const windowStart = new Date(now.getTime() - NOTIFICATION_DEDUP_WINDOW_MS);

  const col = db.collection('user_notifications');

  // Look for an unread notification of same userId+type within the window.
  // readAt is stored as a Firestore Timestamp or null; we query missing field.
  const existing = await col
    .where('userId', '==', userId)
    .where('type', '==', type)
    .where('createdAt', '>=', windowStart)
    .orderBy('createdAt', 'desc')
    .limit(1)
    .get();

  if (!existing.empty) {
    const doc = existing.docs[0];
    const data = doc.data();
    if (!data.readAt) {
      await doc.ref.update({
        createdAt: now,
        message,
        ...(options.context ? { context: options.context } : {}),
      });
      return;
    }
  }

  const notification: Omit<UserNotification, 'id'> = {
    userId,
    type,
    severity: options.severity ?? DEFAULT_SEVERITY[type],
    message,
    ...(options.context ? { context: options.context } : {}),
    createdAt: now,
  };

  await col.add(notification);
}
```

- [ ] **Step 6: Export from the barrel**

Edit `packages/shared/src/index.ts` — add:

```typescript
export * from './notifications.js';
```

- [ ] **Step 7: Run tests to verify pass**

Run: `pnpm --filter @tldl/shared test notifications`
Expected: PASS — all four tests.

- [ ] **Step 8: Build shared**

Run: `pnpm --filter @tldl/shared build`
Expected: exits 0.

- [ ] **Step 9: Commit**

```bash
git add packages/shared/src/notifications.ts packages/shared/src/notifications.test.ts packages/shared/src/types.ts packages/shared/src/index.ts packages/shared/package.json pnpm-lock.yaml
git commit -m "feat(shared): add user notification types and createNotification helper"
```

---

## Phase 2 — Data model wiring

### Task 3: Extend `User` type with `geminiApiKey` fields

**Files:**
- Modify: `packages/shared/src/types.ts`

- [ ] **Step 1: Add the fields**

In `packages/shared/src/types.ts`, find the `User` interface and add these two fields after `podcastConfig`:

```typescript
export interface User {
  id: string;
  email: string;
  passkeyUserId?: string;
  rssToken: string;
  podcastConfig: PodcastConfig;
  /** Encrypted per packages/shared/src/crypto.ts. Absent until configured. */
  geminiApiKey?: EncryptedBlob;
  /** Set when PUT /api/users/config validated the key against Gemini. */
  geminiKeyValidatedAt?: Date;
  /** @deprecated Use webhookProviders[provider].webhookSecret */
  webhookSecret?: string;
  /** @deprecated Use webhookProviders.resend.config.apiKey */
  resendApiKey?: string;
  webhookProviders?: Record<string, UserWebhookProvider>;
  createdAt: Date;
  updatedAt: Date;
}
```

- [ ] **Step 2: Extend `UpdateConfigRequest`**

In the same file, find `UpdateConfigRequest` and extend it:

```typescript
export interface UpdateConfigRequest {
  time?: string;
  timezone?: string;
  voice?: VoiceOption;
  language?: LanguageOption;
  /** Plaintext API key; server validates + encrypts + stores. */
  geminiApiKey?: string;
}
```

- [ ] **Step 3: Build shared**

Run: `pnpm --filter @tldl/shared build`
Expected: exits 0.

- [ ] **Step 4: Commit**

```bash
git add packages/shared/src/types.ts
git commit -m "feat(shared): add geminiApiKey fields to User type"
```

---

### Task 4: Add `userNotifications` collection

**Files:**
- Modify: `packages/server/src/lib/firestore.ts`
- Modify: `packages/jobs/src/lib/firestore.ts`

- [ ] **Step 1: Add to server firestore.ts**

Edit `packages/server/src/lib/firestore.ts`:

```typescript
export const collections = {
  users: db.collection('users'),
  articles: db.collection('articles'),
  userArticles: db.collection('user_articles'),
  credentials: db.collection('credentials'),
  dailyDigests: db.collection('daily_digests'),
  sessions: db.collection('sessions'),
  rssFeeds: db.collection('rss_feeds'),
  userRssFeeds: db.collection('user_rss_feeds'),
  rssFeedEntries: db.collection('rss_feed_entries'),
  webhookEvents: db.collection('webhook_events'),
  userNotifications: db.collection('user_notifications'),
};
```

- [ ] **Step 2: Add to jobs firestore.ts**

Edit `packages/jobs/src/lib/firestore.ts`:

```typescript
export const collections = {
  users: db.collection('users'),
  articles: db.collection('articles'),
  userArticles: db.collection('user_articles'),
  credentials: db.collection('credentials'),
  dailyDigests: db.collection('daily_digests'),
  rssFeeds: db.collection('rss_feeds'),
  userRssFeeds: db.collection('user_rss_feeds'),
  rssFeedEntries: db.collection('rss_feed_entries'),
  userNotifications: db.collection('user_notifications'),
};
```

- [ ] **Step 3: Commit**

```bash
git add packages/server/src/lib/firestore.ts packages/jobs/src/lib/firestore.ts
git commit -m "feat: add user_notifications collection to firestore clients"
```

---

### Task 5: Add Firestore indexes for notifications

**Files:**
- Modify: `firestore.indexes.json`

- [ ] **Step 1: Read current indexes**

Run: `cat firestore.indexes.json`
Expected: JSON with `indexes: [...]` array.

- [ ] **Step 2: Add two composite indexes**

Add these entries to the `indexes` array in `firestore.indexes.json` (keeping existing entries):

```json
{
  "collectionGroup": "user_notifications",
  "queryScope": "COLLECTION",
  "fields": [
    { "fieldPath": "userId", "order": "ASCENDING" },
    { "fieldPath": "createdAt", "order": "DESCENDING" }
  ]
},
{
  "collectionGroup": "user_notifications",
  "queryScope": "COLLECTION",
  "fields": [
    { "fieldPath": "userId", "order": "ASCENDING" },
    { "fieldPath": "type", "order": "ASCENDING" },
    { "fieldPath": "createdAt", "order": "DESCENDING" }
  ]
}
```

The second one supports `createNotification`'s dedup query (`userId == ? AND type == ? AND createdAt >= ?`).

- [ ] **Step 3: Commit**

```bash
git add firestore.indexes.json
git commit -m "feat: add firestore indexes for user_notifications"
```

---

## Phase 3 — Server API changes

### Task 6: Refactor server `summarizeArticle` to take `apiKey`

**Files:**
- Modify: `packages/server/src/lib/gemini.ts`

- [ ] **Step 1: Replace the module contents**

Replace the entire contents of `packages/server/src/lib/gemini.ts` with:

```typescript
/**
 * Gemini AI client for inline article summarization.
 * Each call constructs its own client with the user-provided key.
 */
import { GoogleGenAI } from '@google/genai';
import { SUMMARIZATION_MODEL } from '@tldl/shared';

function createClient(apiKey: string): GoogleGenAI {
  if (!apiKey) {
    throw new Error('summarizeArticle requires an apiKey');
  }
  return new GoogleGenAI({ apiKey });
}

/**
 * Generate a structured summary plus 3-5 tags for an article.
 */
export async function summarizeArticle(
  apiKey: string,
  title: string,
  hostname: string,
  fullText: string
): Promise<{ summary: string; tags: string[] }> {
  const ai = createClient(apiKey);

  const prompt = `You are a professional content summarizer.

Create a structured summary of this article. The summary should be detailed enough to cover all the important points.
Additionally, determine 3-5 relevant tags for this article.

Formatting rules for the summary:
- Use markdown: ## headings, bullet points, **bold** for key terms
- Follow the original article's structure — mirror how the article itself is organized
- Include inline links where relevant (e.g. [spec name](url)) — do NOT consolidate links at the bottom
- Write in clear, informative prose
- Do NOT write in a conversational or podcast style
- Do NOT include the article title as a heading (the reader already sees the title)

Respond strictly with a JSON object in the following format:
{
  "summary": "The markdown-formatted summary here...",
  "tags": ["tag1", "tag2", "tag3"]
}

Article Title: ${title}
Source: ${hostname}

Article Content:
${fullText.substring(0, 20000)}`;

  const response = await ai.models.generateContent({
    model: SUMMARIZATION_MODEL,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
    },
  });

  const text = response.text || '{}';
  try {
    const data = JSON.parse(text);
    return {
      summary: data.summary || '',
      tags: data.tags || [],
    };
  } catch (e) {
    console.error('Failed to parse summarizeArticle JSON:', e);
    return { summary: text, tags: [] };
  }
}

/**
 * Lightweight call used by PUT /api/users/config to verify that a submitted
 * API key is valid. Throws if the key is rejected by Gemini.
 */
export async function verifyApiKey(apiKey: string): Promise<void> {
  const ai = createClient(apiKey);
  await ai.models.generateContent({
    model: SUMMARIZATION_MODEL,
    contents: 'ping',
    config: { maxOutputTokens: 1 },
  });
}
```

- [ ] **Step 2: Typecheck**

Run: `pnpm --filter @tldl/server typecheck`
Expected: PASS for this file (may fail elsewhere — `articles.ts` still calls old signature; fixed in Task 7).

- [ ] **Step 3: Commit** (after Task 7, to keep the tree buildable)

Defer commit until Task 7 completes.

---

### Task 7: Update inline summarization caller in `articles.ts`

**Files:**
- Modify: `packages/server/src/api/articles.ts` (around lines 228-248)

- [ ] **Step 1: Read the current block**

Open `packages/server/src/api/articles.ts` and locate the block starting at "Determine initial status and process content if provided" (near line 227).

- [ ] **Step 2: Replace the inline-summarization block**

Replace the existing block (currently lines 227-248) with:

```typescript
    // Determine initial status and process content if provided
    let status: Article['status'] = 'pending';
    let fullText: string | undefined;
    let summary: string | undefined;
    let tags: string[] | undefined;

    // If content is provided AND the user has a Gemini key, summarize inline.
    // Otherwise leave status='pending' and let the summarizer job handle it.
    if (body.content && body.content.length > 0) {
      fullText = body.content;
      const user = c.get('user');

      if (user.geminiApiKey) {
        try {
          const { decrypt } = await import('@tldl/shared');
          const { summarizeArticle } = await import('../lib/gemini.js');
          const apiKey = decrypt(user.geminiApiKey);
          const result = await summarizeArticle(apiKey, body.title || 'Untitled', hostname, fullText);
          summary = result.summary;
          tags = result.tags;
          status = 'summarized';
        } catch (error) {
          console.error('Inline summarization failed:', error);
          status = 'pending'; // Let the batch job retry with its own notification handling
        }
      }
    }
```

- [ ] **Step 3: Typecheck**

Run: `pnpm --filter @tldl/server typecheck`
Expected: PASS.

- [ ] **Step 4: Run existing tests to confirm nothing regressed**

Run: `pnpm --filter @tldl/server test`
Expected: PASS (the existing `add.test.ts` doesn't cover the inline summarization branch with content; mocks for `GoogleGenAI` remain unaffected when `geminiApiKey` isn't set on the mocked user).

- [ ] **Step 5: Commit (bundles Task 6 + Task 7)**

```bash
git add packages/server/src/lib/gemini.ts packages/server/src/api/articles.ts
git commit -m "refactor(server): summarizeArticle takes apiKey; inline path uses user key"
```

---

### Task 8: Update `GET /api/users/config` response + `PUT` with validation/encryption

**Files:**
- Modify: `packages/server/src/api/users.ts`
- Modify: `packages/server/src/api/users.test.ts`

- [ ] **Step 1: Write failing tests for the new shape**

Add these test cases to `packages/server/src/api/users.test.ts` inside the existing `describe('GET /api/users/config', ...)` and `describe('PUT /api/users/config', ...)` blocks (extend the existing mock to include `geminiApiKey`, `geminiKeyValidatedAt`):

First, update the mock `data()` return to include the new fields. Replace the `data: () => ({ ... })` in the top-level `vi.mock` with:

```typescript
data: () => ({
  rssToken: 'test-token',
  podcastConfig: { time: '07:00', timezone: 'UTC', voice: 'Kore' },
  geminiApiKey: undefined,
  geminiKeyValidatedAt: undefined,
}),
```

Then append these tests inside the file:

```typescript
// Mock the Gemini verifyApiKey function
vi.mock('../lib/gemini.js', () => ({
  summarizeArticle: vi.fn(),
  verifyApiKey: vi.fn(),
}));

// Set a deterministic ENCRYPTION_KEY for crypto tests
process.env.ENCRYPTION_KEY = 'MDEyMzQ1Njc4OTAxMjM0NTY3ODkwMTIzNDU2Nzg5MDE=';

describe('GET /api/users/config (gemini fields)', () => {
  it('exposes hasGeminiApiKey=false when no key is set', async () => {
    const res = await app.request('/api/users/config', {
      method: 'GET',
      headers: { Authorization: 'Bearer test-token' },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.hasGeminiApiKey).toBe(false);
    expect(body.geminiKeyValidatedAt).toBeUndefined();
  });
});

describe('PUT /api/users/config (gemini key)', () => {
  it('stores an encrypted blob when verifyApiKey succeeds', async () => {
    const { verifyApiKey } = await import('../lib/gemini.js');
    (verifyApiKey as any).mockResolvedValueOnce(undefined);

    const { collections } = await import('../lib/firestore.js');
    const updateSpy = vi.fn().mockResolvedValue(undefined);
    (collections.users.doc as any).mockReturnValueOnce({
      update: updateSpy,
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({
          rssToken: 'test-token',
          podcastConfig: { time: '07:00', timezone: 'UTC', voice: 'Kore' },
        }),
      }),
    });

    const res = await app.request('/api/users/config', {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer test-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ geminiApiKey: 'AIza-test-key' }),
    });
    expect(res.status).toBe(200);
    expect(verifyApiKey).toHaveBeenCalledWith('AIza-test-key');
    expect(updateSpy).toHaveBeenCalled();
    const update = updateSpy.mock.calls[0][0];
    expect(update).toHaveProperty('geminiApiKey');
    expect(update.geminiApiKey).toMatchObject({ v: 1 });
    expect(update).toHaveProperty('geminiKeyValidatedAt');
  });

  it('returns 400 and does not store when verifyApiKey throws', async () => {
    const { verifyApiKey } = await import('../lib/gemini.js');
    (verifyApiKey as any).mockRejectedValueOnce(new Error('API key not valid'));

    const { collections } = await import('../lib/firestore.js');
    const updateSpy = vi.fn().mockResolvedValue(undefined);
    (collections.users.doc as any).mockReturnValueOnce({
      update: updateSpy,
      get: vi.fn().mockResolvedValue({ exists: true, data: () => ({}) }),
    });

    const res = await app.request('/api/users/config', {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer test-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ geminiApiKey: 'bad-key' }),
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('invalid_api_key');
    expect(updateSpy).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `pnpm --filter @tldl/server test users`
Expected: FAIL — current route doesn't return `hasGeminiApiKey`, doesn't handle `geminiApiKey` in body, `verifyApiKey` doesn't exist.

- [ ] **Step 3: Implement changes in `users.ts`**

Replace `packages/server/src/api/users.ts` contents with:

```typescript
import { Hono } from 'hono';
import { randomUUID } from 'crypto';
import { collections } from '../lib/firestore.js';
import { authMiddleware } from '../lib/auth.js';
import { verifyApiKey } from '../lib/gemini.js';
import { DEFAULT_PODCAST_CONFIG, encrypt } from '@tldl/shared';
import type { User, CreateUserRequest, CreateUserResponse, UpdateConfigRequest } from '@tldl/shared';
import type { AppVariables } from '../lib/types.js';

const app = new Hono<{ Variables: AppVariables }>();

// POST /api/users — create or sync
app.post('/', async (c) => {
  const body = await c.req.json<Partial<CreateUserRequest>>().catch(() => ({} as Partial<CreateUserRequest>));
  const now = new Date();
  let userId = body.userId;
  let rssToken = body.rssToken;
  let email = body.email;

  if (userId && rssToken) {
    const userDoc = await collections.users.doc(userId).get();
    if (userDoc.exists) {
      const data = userDoc.data() as User;
      if (data.rssToken !== rssToken) {
        return c.json({ error: 'Invalid rssToken for existing userId' }, 401);
      }
      const response: CreateUserResponse = { userId, rssToken };
      return c.json(response, 200);
    }
  } else {
    userId = randomUUID();
    rssToken = randomUUID();
  }

  if (!email) {
    return c.json({ error: 'email is required for new users' }, 400);
  }

  const user: Omit<User, 'id'> = {
    email,
    rssToken,
    podcastConfig: { ...DEFAULT_PODCAST_CONFIG },
    createdAt: now,
    updatedAt: now,
  };

  await collections.users.doc(userId).set(user);

  const response: CreateUserResponse = { userId, rssToken };
  return c.json(response, 201);
});

// GET /api/users/config
app.get('/config', authMiddleware, async (c) => {
  const user = c.get('user');
  return c.json({
    podcastConfig: user.podcastConfig,
    hasGeminiApiKey: !!user.geminiApiKey,
    geminiKeyValidatedAt: user.geminiKeyValidatedAt
      ? (user.geminiKeyValidatedAt instanceof Date
          ? user.geminiKeyValidatedAt.toISOString()
          : (user.geminiKeyValidatedAt as unknown as { toDate: () => Date }).toDate().toISOString())
      : undefined,
  });
});

// PUT /api/users/config
app.put('/config', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const body = await c.req.json<UpdateConfigRequest>();

  const updates: Record<string, unknown> = {
    updatedAt: new Date(),
  };

  if (body.time) updates['podcastConfig.time'] = body.time;
  if (body.timezone) updates['podcastConfig.timezone'] = body.timezone;
  if (body.voice) updates['podcastConfig.voice'] = body.voice;
  if (body.language) updates['podcastConfig.language'] = body.language;

  if (body.geminiApiKey !== undefined) {
    const trimmed = body.geminiApiKey.trim();
    if (!trimmed) {
      return c.json({ error: 'invalid_api_key', message: 'API key cannot be empty' }, 400);
    }
    try {
      await verifyApiKey(trimmed);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Key verification failed';
      return c.json({ error: 'invalid_api_key', message }, 400);
    }
    updates.geminiApiKey = encrypt(trimmed);
    updates.geminiKeyValidatedAt = new Date();
  }

  await collections.users.doc(userId).update(updates);

  const userDoc = await collections.users.doc(userId).get();
  const user = userDoc.data() as User;

  return c.json({
    podcastConfig: user.podcastConfig,
    hasGeminiApiKey: !!user.geminiApiKey,
    geminiKeyValidatedAt: user.geminiKeyValidatedAt
      ? (user.geminiKeyValidatedAt instanceof Date
          ? user.geminiKeyValidatedAt.toISOString()
          : (user.geminiKeyValidatedAt as unknown as { toDate: () => Date }).toDate().toISOString())
      : undefined,
  });
});

// DELETE /api/users/config/gemini-key
app.delete('/config/gemini-key', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const { FieldValue } = await import('@google-cloud/firestore');
  await collections.users.doc(userId).update({
    geminiApiKey: FieldValue.delete(),
    geminiKeyValidatedAt: FieldValue.delete(),
    updatedAt: new Date(),
  });
  return c.json({ ok: true });
});

export { app as usersRoutes };
```

- [ ] **Step 4: Run tests to verify pass**

Run: `pnpm --filter @tldl/server test users`
Expected: PASS — including the three new tests.

- [ ] **Step 5: Commit**

```bash
git add packages/server/src/api/users.ts packages/server/src/api/users.test.ts
git commit -m "feat(server): validate and encrypt per-user Gemini API key on save"
```

---

### Task 9: Add notifications API routes

**Files:**
- Create: `packages/server/src/api/notifications.ts`
- Create: `packages/server/src/api/notifications.test.ts`
- Modify: `packages/server/src/index.ts`

- [ ] **Step 1: Write failing tests**

Create `packages/server/src/api/notifications.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { notificationsRoutes } from './notifications.js';

const now = new Date('2026-04-19T10:00:00Z');

vi.mock('../lib/firestore.js', () => {
  const docs = [
    {
      id: 'n1',
      data: () => ({
        userId: 'user-123',
        type: 'gemini_key_missing',
        severity: 'warning',
        message: 'Configure your key',
        createdAt: { toDate: () => now },
        readAt: null,
      }),
      ref: { update: vi.fn().mockResolvedValue(undefined), delete: vi.fn().mockResolvedValue(undefined) },
    },
  ];
  const collectionObj: any = {
    where: vi.fn(() => collectionObj),
    orderBy: vi.fn(() => collectionObj),
    limit: vi.fn(() => collectionObj),
    get: vi.fn().mockResolvedValue({ empty: false, size: docs.length, docs }),
    doc: vi.fn((id: string) => ({
      get: vi.fn().mockResolvedValue({
        exists: true,
        id,
        data: () => ({ userId: 'user-123', readAt: null }),
      }),
      update: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
    })),
  };
  return {
    collections: {
      users: {
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({
            exists: true,
            data: () => ({ rssToken: 'test-token', podcastConfig: {} }),
          }),
        })),
        where: vi.fn(() => ({
          limit: vi.fn(() => ({
            get: vi.fn().mockResolvedValue({
              empty: false,
              docs: [{
                id: 'user-123',
                data: () => ({ rssToken: 'test-token', podcastConfig: {} }),
              }],
            }),
          })),
        })),
      },
      sessions: {
        doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: false }) })),
      },
      userNotifications: collectionObj,
    },
  };
});

describe('Notifications routes', () => {
  let app: Hono;
  beforeEach(() => {
    app = new Hono();
    app.route('/api/notifications', notificationsRoutes);
  });

  it('requires auth', async () => {
    const res = await app.request('/api/notifications', { method: 'GET' });
    expect(res.status).toBe(401);
  });

  it('lists notifications for the authenticated user', async () => {
    const res = await app.request('/api/notifications', {
      method: 'GET',
      headers: { Authorization: 'Bearer test-token' },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.notifications).toHaveLength(1);
    expect(body.notifications[0].type).toBe('gemini_key_missing');
  });

  it('returns unread count', async () => {
    const res = await app.request('/api/notifications/unread-count', {
      method: 'GET',
      headers: { Authorization: 'Bearer test-token' },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.count).toBe(1);
  });

  it('marks one notification as read', async () => {
    const res = await app.request('/api/notifications/n1/read', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token' },
    });
    expect(res.status).toBe(200);
  });

  it('marks all as read', async () => {
    const res = await app.request('/api/notifications/read-all', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token' },
    });
    expect(res.status).toBe(200);
  });

  it('deletes a notification', async () => {
    const res = await app.request('/api/notifications/n1', {
      method: 'DELETE',
      headers: { Authorization: 'Bearer test-token' },
    });
    expect(res.status).toBe(200);
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `pnpm --filter @tldl/server test notifications`
Expected: FAIL — module `./notifications.js` not found.

- [ ] **Step 3: Implement the routes**

Create `packages/server/src/api/notifications.ts`:

```typescript
import { Hono } from 'hono';
import { FieldValue } from '@google-cloud/firestore';
import { collections } from '../lib/firestore.js';
import { authMiddleware } from '../lib/auth.js';
import type { UserNotification } from '@tldl/shared';
import type { AppVariables } from '../lib/types.js';

const app = new Hono<{ Variables: AppVariables }>();

app.use('*', authMiddleware);

// GET /api/notifications?unreadOnly=true&limit=50
app.get('/', async (c) => {
  const userId = c.get('userId');
  const unreadOnly = c.req.query('unreadOnly') === 'true';
  const limit = Math.min(parseInt(c.req.query('limit') || '50', 10) || 50, 200);

  let query = collections.userNotifications
    .where('userId', '==', userId)
    .orderBy('createdAt', 'desc')
    .limit(limit);

  const snapshot = await query.get();

  const notifications = snapshot.docs
    .map((doc) => {
      const data = doc.data();
      const createdAt = (data.createdAt as FirebaseFirestore.Timestamp).toDate();
      const readAt = data.readAt
        ? (data.readAt as FirebaseFirestore.Timestamp).toDate()
        : undefined;
      return {
        id: doc.id,
        userId: data.userId as string,
        type: data.type as UserNotification['type'],
        severity: data.severity as UserNotification['severity'],
        message: data.message as string,
        context: data.context as Record<string, string> | undefined,
        createdAt: createdAt.toISOString(),
        readAt: readAt?.toISOString(),
      };
    })
    .filter((n) => (unreadOnly ? !n.readAt : true));

  return c.json({ notifications });
});

// GET /api/notifications/unread-count
app.get('/unread-count', async (c) => {
  const userId = c.get('userId');
  const snapshot = await collections.userNotifications
    .where('userId', '==', userId)
    .orderBy('createdAt', 'desc')
    .limit(200)
    .get();
  const count = snapshot.docs.filter((doc) => !doc.data().readAt).length;
  return c.json({ count });
});

// POST /api/notifications/:id/read
app.post('/:id/read', async (c) => {
  const userId = c.get('userId');
  const id = c.req.param('id');
  const doc = await collections.userNotifications.doc(id).get();
  if (!doc.exists || doc.data()?.userId !== userId) {
    return c.json({ error: 'Not found' }, 404);
  }
  await collections.userNotifications.doc(id).update({ readAt: new Date() });
  return c.json({ ok: true });
});

// POST /api/notifications/read-all
app.post('/read-all', async (c) => {
  const userId = c.get('userId');
  const snapshot = await collections.userNotifications
    .where('userId', '==', userId)
    .orderBy('createdAt', 'desc')
    .limit(200)
    .get();
  const now = new Date();
  await Promise.all(
    snapshot.docs
      .filter((d) => !d.data().readAt)
      .map((d) => d.ref.update({ readAt: now })),
  );
  return c.json({ ok: true });
});

// DELETE /api/notifications/:id
app.delete('/:id', async (c) => {
  const userId = c.get('userId');
  const id = c.req.param('id');
  const doc = await collections.userNotifications.doc(id).get();
  if (!doc.exists || doc.data()?.userId !== userId) {
    return c.json({ error: 'Not found' }, 404);
  }
  await collections.userNotifications.doc(id).delete();
  return c.json({ ok: true });
});

export { app as notificationsRoutes };
```

- [ ] **Step 4: Mount in the main router**

Edit `packages/server/src/index.ts` — add the import and route:

```typescript
import { notificationsRoutes } from './api/notifications.js';
// …
app.route('/api/notifications', notificationsRoutes);
```

Place the `app.route` line near the other `/api/*` routes.

- [ ] **Step 5: Run tests**

Run: `pnpm --filter @tldl/server test notifications`
Expected: PASS — all six tests.

- [ ] **Step 6: Commit**

```bash
git add packages/server/src/api/notifications.ts packages/server/src/api/notifications.test.ts packages/server/src/index.ts
git commit -m "feat(server): add notifications API (list, unread-count, read, delete)"
```

---

## Phase 4 — Jobs

### Task 10: Create Gemini error classifier

**Files:**
- Create: `packages/jobs/src/lib/gemini-errors.ts`
- Create: `packages/jobs/src/lib/gemini-errors.test.ts`

- [ ] **Step 1: Write failing tests**

Create `packages/jobs/src/lib/gemini-errors.test.ts`:

```typescript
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
```

- [ ] **Step 2: Run tests to verify failure**

Run: `pnpm --filter @tldl/jobs test gemini-errors`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the classifier**

Create `packages/jobs/src/lib/gemini-errors.ts`:

```typescript
import type { NotificationType } from '@tldl/shared';

export interface ClassifiedGeminiError {
  type: NotificationType;
  transient: boolean;
  message: string;
}

function extractStatus(err: unknown): number | undefined {
  if (typeof err === 'object' && err !== null) {
    const anyErr = err as { status?: number; code?: number };
    if (typeof anyErr.status === 'number') return anyErr.status;
    if (typeof anyErr.code === 'number') return anyErr.code;
  }
  return undefined;
}

function extractMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  try { return JSON.stringify(err); } catch { return 'Unknown error'; }
}

export function classifyGeminiError(err: unknown): ClassifiedGeminiError {
  const status = extractStatus(err);
  const message = extractMessage(err);

  if (status === 401 || status === 403 || /API[_ ]KEY[_ ]INVALID|INVALID_ARGUMENT.*api.?key/i.test(message)) {
    return { type: 'gemini_key_invalid', transient: false, message };
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|rate.?limit|quota/i.test(message)) {
    return { type: 'quota_exceeded', transient: false, message };
  }
  if ((status !== undefined && status >= 500 && status < 600) ||
      /ETIMEDOUT|ECONNRESET|ENETUNREACH|EAI_AGAIN|fetch failed|network/i.test(message)) {
    return { type: 'generic_error', transient: true, message };
  }
  return { type: 'generic_error', transient: false, message };
}
```

- [ ] **Step 4: Run tests to verify pass**

Run: `pnpm --filter @tldl/jobs test gemini-errors`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/jobs/src/lib/gemini-errors.ts packages/jobs/src/lib/gemini-errors.test.ts
git commit -m "feat(jobs): classify Gemini errors for notification routing"
```

---

### Task 11: Refactor jobs `gemini.ts` to take `apiKey` per function

**Files:**
- Modify: `packages/jobs/src/lib/gemini.ts`

- [ ] **Step 1: Replace the top of the file**

In `packages/jobs/src/lib/gemini.ts`, replace the module-level client initialization (lines around 21):

```typescript
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });
```

With a factory:

```typescript
function createClient(apiKey: string): GoogleGenAI {
  if (!apiKey) {
    throw new Error('Gemini call requires an apiKey');
  }
  return new GoogleGenAI({ apiKey });
}
```

- [ ] **Step 2: Update `summarizeArticle` signature**

Change the signature to accept `apiKey` as the first argument and construct a client inside:

```typescript
export async function summarizeArticle(
  apiKey: string,
  title: string,
  hostname: string,
  fullText: string
): Promise<{ summary: string; tags: string[] }> {
  const ai = createClient(apiKey);
  // ... body unchanged except replacing bare `ai.models.generateContent(...)` references
```

Replace the existing `ai.models.generateContent(...)` inside this function to use the local `ai`.

- [ ] **Step 3: Update `generatePodcastScript` signature**

```typescript
export async function generatePodcastScript(
  apiKey: string,
  summaries: Array<{ title: string; hostname: string; summary: string }>,
  language: LanguageOption = 'en'
): Promise<{ title: string; script: string }> {
  const ai = createClient(apiKey);
  // ... body unchanged
```

- [ ] **Step 4: Update `generateAudio` signature**

```typescript
export async function generateAudio(
  apiKey: string,
  script: string,
  language: LanguageOption = 'en'
): Promise<{ buffer: Buffer; chunkDurations: number[] }> {
  const ai = createClient(apiKey);
  // ... body unchanged
```

- [ ] **Step 5: Typecheck (expected to fail on callers)**

Run: `pnpm --filter @tldl/jobs typecheck`
Expected: FAIL — `summarizer.ts`, `podcaster.ts` still call the old signatures. Fixed in Tasks 12-13.

---

### Task 12: Update `summarizer.ts` to per-user keys + notifications

**Files:**
- Modify: `packages/jobs/src/summarizer.ts`

- [ ] **Step 1: Rewrite the `main()` body for per-user grouping**

Replace the contents of `packages/jobs/src/summarizer.ts` with:

```typescript
/**
 * Batch A: Hourly Summarizer Job — per-user Gemini keys.
 *
 * For each user with pending user_articles:
 * 1. Decrypt their Gemini key (or notify + skip)
 * 2. For each pending article, scrape + summarize with their key
 * 3. Notify on failures, mark articles failed/pending appropriately
 */

import './lib/env.js';
import { db, collections } from './lib/firestore.js';
import { scrapeArticle } from './lib/scraper.js';
import { summarizeArticle } from './lib/gemini.js';
import { classifyGeminiError } from './lib/gemini-errors.js';
import { uploadSummary } from './lib/storage.js';
import {
  SUMMARIZER_BATCH_LIMIT,
  resolveCanonicalUrl,
  hashUrl,
  generateSlug,
  summaryGcsPath,
  decrypt,
  createNotification,
  EncryptionError,
} from '@tldl/shared';
import type { Article, EncryptedBlob } from '@tldl/shared';

interface PendingUserArticle {
  userArticleId: string;
  articleId: string;
}

async function resolveUserKey(userId: string, blob?: EncryptedBlob): Promise<string | null> {
  if (!blob) {
    await createNotification(
      db,
      userId,
      'gemini_key_missing',
      'Configure your Gemini API key in Settings to resume processing.',
    );
    return null;
  }
  try {
    return decrypt(blob);
  } catch (err) {
    if (err instanceof EncryptionError) {
      await createNotification(
        db,
        userId,
        'gemini_key_invalid',
        'Your stored Gemini API key could not be decrypted. Please re-enter it in Settings.',
      );
      return null;
    }
    throw err;
  }
}

async function main() {
  console.log('🔄 Starting summarizer job...');
  const startTime = Date.now();

  try {
    // Fetch pending user_articles grouped by user
    const snapshot = await collections.userArticles
      .where('status', '==', 'pending')
      .limit(SUMMARIZER_BATCH_LIMIT * 4) // over-fetch so each user gets a fair slice
      .get();

    if (snapshot.empty) {
      console.log('✅ No pending user articles');
      return;
    }

    const byUser = new Map<string, PendingUserArticle[]>();
    for (const doc of snapshot.docs) {
      const data = doc.data();
      const userId = data.userId as string;
      const articleId = data.articleId as string;
      if (!byUser.has(userId)) byUser.set(userId, []);
      byUser.get(userId)!.push({ userArticleId: doc.id, articleId });
    }
    console.log(`👥 ${byUser.size} user(s) with pending articles`);

    let successCount = 0;
    let errorCount = 0;

    for (const [userId, items] of byUser.entries()) {
      const userDoc = await collections.users.doc(userId).get();
      if (!userDoc.exists) {
        console.warn(`  ⚠️ User ${userId} not found, skipping`);
        continue;
      }
      const userData = userDoc.data()!;
      const apiKey = await resolveUserKey(userId, userData.geminiApiKey as EncryptedBlob | undefined);
      if (!apiKey) {
        console.log(`  ⏭️ ${userId}: no valid key, skipped ${items.length} article(s)`);
        continue;
      }

      const capped = items.slice(0, SUMMARIZER_BATCH_LIMIT);
      for (const { articleId } of capped) {
        const articleDoc = await collections.articles.doc(articleId).get();
        if (!articleDoc.exists) continue;
        const data = articleDoc.data()!;
        // If already summarized (shared cache), skip — shared Article is reused.
        if (data.status === 'summarized' || data.status === 'failed') continue;

        const url = data.url as string;
        const title = data.title as string;
        const hostname = data.hostname as string;

        console.log(`\n📄 [${userId}] ${title}`);
        try {
          const scraped = await scrapeArticle(url);
          if (!scraped.content || scraped.content.length < 100) {
            throw new Error('Insufficient content scraped');
          }

          const { summary, tags } = await summarizeArticle(
            apiKey,
            scraped.title || title,
            hostname,
            scraped.content,
          );

          const canonicalResult = resolveCanonicalUrl(url, scraped.linkCanonical, scraped.ogUrl);

          let markdownContent = '---\n';
          markdownContent += `url: ${url}\n`;
          markdownContent += `title: "${(scraped.title || title).replace(/"/g, '\\"')}"\n`;
          markdownContent += `date: ${new Date().toISOString()}\n`;
          if (tags && tags.length > 0) {
            markdownContent += 'tags:\n';
            tags.forEach((tag) => { markdownContent += `  - ${tag}\n`; });
          }
          markdownContent += '---\n\n';
          markdownContent += `# ${scraped.title || title}\n\n> Source: [${hostname}](${url})\n\n${summary}`;

          const slug = generateSlug(scraped.title || title, data.urlHash as string);
          const gcsPath = summaryGcsPath(hostname, slug);
          const summaryUrl = await uploadSummary(gcsPath, markdownContent);

          const updateData: Record<string, unknown> = {
            fullText: scraped.content,
            summaryUrl,
            summaryGcsPath: gcsPath,
            status: 'summarized',
            tags,
          };
          if (canonicalResult.source !== 'normalized') {
            updateData.canonicalUrl = canonicalResult.canonicalUrl;
            updateData.urlHash = hashUrl(canonicalResult.canonicalUrl);
          }
          await collections.articles.doc(articleId).update(updateData);

          if (tags && tags.length > 0) {
            const uaSnapshot = await collections.userArticles
              .where('articleId', '==', articleId)
              .get();
            if (!uaSnapshot.empty) {
              const tagBatch = db.batch();
              for (const uaDoc of uaSnapshot.docs) {
                tagBatch.update(uaDoc.ref, { tags });
              }
              await tagBatch.commit();
            }
          }

          successCount++;
        } catch (err) {
          const classified = classifyGeminiError(err);
          console.error(`   ❌ ${classified.type}: ${classified.message}`);

          await collections.articles.doc(articleId).update({
            status: 'failed',
            errorLog: `${classified.type}: ${classified.message}`,
          });

          if (classified.type === 'gemini_key_invalid') {
            await createNotification(db, userId, 'gemini_key_invalid',
              `Gemini rejected your API key while summarizing "${title}". Update it in Settings.`,
              { context: { articleId, hostname } });
          } else if (classified.type === 'quota_exceeded') {
            await createNotification(db, userId, 'quota_exceeded',
              `Your Gemini quota was exceeded while summarizing "${title}".`,
              { context: { articleId, hostname } });
          } else {
            await createNotification(db, userId, 'summarization_failed',
              `Failed to summarize "${title}": ${classified.message}`,
              { context: { articleId, hostname } });
          }

          errorCount++;
        }
      }
    }

    const duration = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log(`\n📊 Summary: ✅ ${successCount}  ❌ ${errorCount}  ⏱️ ${duration}s`);
  } catch (error) {
    console.error('❌ Job failed:', error);
    process.exit(1);
  }

  console.log('✅ Summarizer job complete');
}

main();
```

- [ ] **Step 2: Typecheck**

Run: `pnpm --filter @tldl/jobs typecheck`
Expected: PASS for `summarizer.ts`; `podcaster.ts` still fails (fixed in Task 13).

---

### Task 13: Update `podcaster.ts` to per-user keys + notifications

**Files:**
- Modify: `packages/jobs/src/podcaster.ts`

- [ ] **Step 1: Add imports near the top**

Edit `packages/jobs/src/podcaster.ts`. Replace the imports block (lines ~14-21) with:

```typescript
import './lib/env.js';
import { randomUUID } from 'crypto';
import { collections, db } from './lib/firestore.js';
import { uploadAudio, fetchSummary } from './lib/storage.js';
import { generatePodcastScript, generateAudio, generateShowNotes, generateLrc } from './lib/gemini.js';
import { classifyGeminiError } from './lib/gemini-errors.js';
import { parseBuffer } from 'music-metadata';
import {
  decrypt,
  createNotification,
  EncryptionError,
} from '@tldl/shared';
import type { Article, DailyDigest, LanguageOption, EncryptedBlob } from '@tldl/shared';
```

- [ ] **Step 2: Resolve the user key before script/audio**

Inside the per-user `try { ... }` block (after `const userData = userDoc.data();`), add the key resolution at the very start of the try:

```typescript
      try {
        // Resolve the user's Gemini key; skip + notify if absent/invalid.
        const blob = userData?.geminiApiKey as EncryptedBlob | undefined;
        let apiKey: string;
        if (!blob) {
          await createNotification(db, userId, 'gemini_key_missing',
            'Configure your Gemini API key in Settings to generate podcasts.');
          console.log('   ⏭️ no Gemini key, skipping');
          skippedCount++;
          continue;
        }
        try {
          apiKey = decrypt(blob);
        } catch (err) {
          if (err instanceof EncryptionError) {
            await createNotification(db, userId, 'gemini_key_invalid',
              'Your stored Gemini API key could not be decrypted. Please re-enter it in Settings.');
            skippedCount++;
            continue;
          }
          throw err;
        }

        // ... existing code: fetch user's pending articles, etc.
```

- [ ] **Step 3: Pass `apiKey` into `generatePodcastScript` and `generateAudio`**

In the same block, change:

```typescript
const { title: episodeTitle, script } = await generatePodcastScript(summaries, language);
```

to:

```typescript
const { title: episodeTitle, script } = await generatePodcastScript(apiKey, summaries, language);
```

And change:

```typescript
const { buffer: audioBuffer, chunkDurations } = await generateAudio(script, language);
```

to:

```typescript
const { buffer: audioBuffer, chunkDurations } = await generateAudio(apiKey, script, language);
```

- [ ] **Step 4: Replace the outer catch to produce notifications**

Replace the existing catch block at the end of the per-user loop:

```typescript
      } catch (error) {
        console.error(`   ❌ Error processing user:`, error);
        errorCount++;
      }
```

with:

```typescript
      } catch (error) {
        const classified = classifyGeminiError(error);
        console.error(`   ❌ ${classified.type}: ${classified.message}`);

        // Distinguish TTS vs script failures by phase — heuristic: if `audioBuffer`
        // would have been computed we mark tts_failed, otherwise podcast_failed.
        // (Since we don't thread that state out, use the error message as a hint.)
        const isTts = /TTS|audio|speech/i.test(classified.message);

        if (classified.type === 'gemini_key_invalid') {
          await createNotification(db, userId, 'gemini_key_invalid',
            'Gemini rejected your API key while generating your podcast. Update it in Settings.',
            { context: { date: todayDate } });
        } else if (classified.type === 'quota_exceeded') {
          await createNotification(db, userId, 'quota_exceeded',
            'Your Gemini quota was exceeded while generating your podcast.',
            { context: { date: todayDate } });
        } else if (isTts) {
          await createNotification(db, userId, 'tts_failed',
            `TTS failed while generating your podcast: ${classified.message}`,
            { context: { date: todayDate } });
        } else {
          await createNotification(db, userId, 'podcast_failed',
            `Podcast generation failed: ${classified.message}`,
            { context: { date: todayDate } });
        }

        errorCount++;
      }
```

- [ ] **Step 5: Typecheck**

Run: `pnpm --filter @tldl/jobs typecheck`
Expected: PASS.

- [ ] **Step 6: Run all jobs tests**

Run: `pnpm --filter @tldl/jobs test`
Expected: PASS (existing tests still pass; new error classifier test passes).

- [ ] **Step 7: Commit (bundles Tasks 11-13)**

```bash
git add packages/jobs/src/lib/gemini.ts packages/jobs/src/summarizer.ts packages/jobs/src/podcaster.ts
git commit -m "feat(jobs): use per-user Gemini keys; emit user notifications on failure"
```

---

## Phase 5 — UI

### Task 14: Add Gemini key card to the dashboard settings UI

**Files:**
- Modify: `packages/server/src/view/dashboard.tsx` (or the settings-containing view — verify the path by grepping for `podcastConfig` in view files)
- Modify: `packages/server/public/js/dashboard.js` (add the Save/Remove handlers)

- [ ] **Step 1: Locate the settings section**

Run: `grep -rn "podcastConfig" packages/server/src/view packages/server/public/js`
Expected output: the current settings section renders `podcastConfig.time/timezone/voice/language`.

- [ ] **Step 2: Add the key card in `dashboard.tsx`**

Add a new settings card in the same settings container (use the existing patterns — e.g., wrap in the existing card CSS classes):

```tsx
<div class="card">
  <h3>Gemini API Key</h3>
  <p class="muted">
    Your key powers article summaries and podcast generation. Get one at{' '}
    <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a>.
  </p>
  <p id="gemini-key-status">
    {user.geminiApiKey
      ? <span class="status-ok">Configured • validated {user.geminiKeyValidatedAt ? new Date(user.geminiKeyValidatedAt).toLocaleDateString() : ''}</span>
      : <span class="status-warn">Not configured — processing is paused</span>}
  </p>
  <div class="input-row">
    <input type="password" id="gemini-key-input" placeholder="AIza..." autocomplete="off" />
    <button type="button" id="gemini-key-toggle" aria-label="Toggle visibility">👁</button>
  </div>
  <div class="button-row">
    <button type="button" id="gemini-key-save" class="btn-primary">Save</button>
    <button type="button" id="gemini-key-remove" class="btn-secondary">Remove</button>
  </div>
  <p id="gemini-key-feedback" class="feedback"></p>
</div>
```

The exact JSX class names should match what the file already uses — adapt wrappers if this view uses other names like `settings-card` etc.

- [ ] **Step 3: Add the save/remove handlers in `dashboard.js`**

Append to `packages/server/public/js/dashboard.js`:

```javascript
(function() {
  const input = document.getElementById('gemini-key-input');
  const save = document.getElementById('gemini-key-save');
  const remove = document.getElementById('gemini-key-remove');
  const toggle = document.getElementById('gemini-key-toggle');
  const feedback = document.getElementById('gemini-key-feedback');
  const status = document.getElementById('gemini-key-status');
  if (!save || !remove) return;

  toggle?.addEventListener('click', () => {
    input.type = input.type === 'password' ? 'text' : 'password';
  });

  save.addEventListener('click', async () => {
    const value = input.value.trim();
    if (!value) {
      feedback.textContent = 'Enter a key first.';
      feedback.className = 'feedback err';
      return;
    }
    feedback.textContent = 'Validating…';
    feedback.className = 'feedback';
    save.disabled = true;
    try {
      const res = await fetch('/api/users/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ geminiApiKey: value }),
      });
      const body = await res.json();
      if (!res.ok) {
        feedback.textContent = body.message || body.error || 'Invalid key';
        feedback.className = 'feedback err';
      } else {
        feedback.textContent = 'Saved.';
        feedback.className = 'feedback ok';
        input.value = '';
        if (status) status.innerHTML = '<span class="status-ok">Configured • validated ' + new Date().toLocaleDateString() + '</span>';
      }
    } catch (err) {
      feedback.textContent = String(err);
      feedback.className = 'feedback err';
    } finally {
      save.disabled = false;
    }
  });

  remove.addEventListener('click', async () => {
    if (!confirm('Remove your Gemini API key? Processing will pause until you add one again.')) return;
    remove.disabled = true;
    try {
      const res = await fetch('/api/users/config/gemini-key', { method: 'DELETE' });
      if (res.ok) {
        feedback.textContent = 'Removed.';
        feedback.className = 'feedback ok';
        if (status) status.innerHTML = '<span class="status-warn">Not configured — processing is paused</span>';
      } else {
        feedback.textContent = 'Failed to remove';
        feedback.className = 'feedback err';
      }
    } finally {
      remove.disabled = false;
    }
  });
})();
```

- [ ] **Step 4: Add minimal CSS**

Append to `packages/server/public/style.css` (or whichever stylesheet the dashboard uses — check existing `<link rel="stylesheet">` tags in `dashboard.tsx`):

```css
.status-ok { color: #10b981; }
.status-warn { color: #f59e0b; }
.feedback.ok { color: #10b981; }
.feedback.err { color: #ef4444; }
.input-row { display: flex; gap: 0.5rem; align-items: center; }
.input-row input { flex: 1; }
.button-row { display: flex; gap: 0.5rem; margin-top: 0.5rem; }
```

- [ ] **Step 5: Manual smoke test**

Run: `pnpm emulator` in one terminal, then `pnpm dev` in another, then in a third:

```bash
ENCRYPTION_KEY=$(openssl rand -base64 32) pnpm dev
```

Open `http://localhost:8080/dashboard`, sign in, confirm the new card renders, try saving a fake key (should show "Invalid key"), try removing (should reset the status).

- [ ] **Step 6: Commit**

```bash
git add packages/server/src/view/dashboard.tsx packages/server/public/js/dashboard.js packages/server/public/style.css
git commit -m "feat(ui): add Gemini API key card with validate/save/remove"
```

---

### Task 15: Add dashboard banner for missing key

**Files:**
- Modify: `packages/server/src/view/dashboard.tsx` (near the top of the page body)

- [ ] **Step 1: Add the banner**

Near the top of the dashboard's JSX body (before the main content), insert:

```tsx
{!user.geminiApiKey && (
  <div class="banner banner-warn">
    <strong>Gemini API key required.</strong>{' '}
    Your articles won't be summarized and podcasts won't be generated until you configure a key.{' '}
    <a href="#gemini-key-input">Configure now →</a>
  </div>
)}
```

Adjust the anchor target to match the ID of the settings input added in Task 14.

- [ ] **Step 2: Add banner CSS**

Append to `packages/server/public/style.css`:

```css
.banner { padding: 0.75rem 1rem; border-radius: 6px; margin-bottom: 1rem; }
.banner-warn { background: #fef3c7; color: #78350f; border: 1px solid #fcd34d; }
.banner a { color: inherit; font-weight: 600; }
```

- [ ] **Step 3: Manual smoke test**

Reload dashboard logged in as a user without a key → banner appears. Add a key → reload → banner disappears.

- [ ] **Step 4: Commit**

```bash
git add packages/server/src/view/dashboard.tsx packages/server/public/style.css
git commit -m "feat(ui): show missing-key banner on dashboard"
```

---

### Task 16: Add notifications panel (bell icon + dropdown)

**Files:**
- Modify: `packages/server/src/view/dashboard.tsx` (add bell in the header)
- Modify: `packages/server/public/js/dashboard.js` (fetch + render + mark-read)
- Modify: `packages/server/public/style.css`

- [ ] **Step 1: Add the bell + panel markup**

In the dashboard header (same row that already has the user's email / logout button), add:

```tsx
<div class="notifications-wrap">
  <button id="notif-bell" type="button" class="icon-btn" aria-label="Notifications">
    🔔 <span id="notif-count" class="badge" hidden>0</span>
  </button>
  <div id="notif-panel" class="notif-panel" hidden>
    <div class="notif-header">
      <strong>Notifications</strong>
      <button type="button" id="notif-mark-all">Mark all read</button>
    </div>
    <ul id="notif-list"></ul>
  </div>
</div>
```

- [ ] **Step 2: Add the script**

Append to `packages/server/public/js/dashboard.js`:

```javascript
(function() {
  const bell = document.getElementById('notif-bell');
  const panel = document.getElementById('notif-panel');
  const list = document.getElementById('notif-list');
  const badge = document.getElementById('notif-count');
  const markAll = document.getElementById('notif-mark-all');
  if (!bell || !panel || !list) return;

  async function refresh() {
    try {
      const cnt = await (await fetch('/api/notifications/unread-count')).json();
      if (cnt.count > 0) {
        badge.hidden = false;
        badge.textContent = String(cnt.count);
      } else {
        badge.hidden = true;
      }
    } catch {}
  }

  async function loadList() {
    const res = await fetch('/api/notifications?limit=25');
    const body = await res.json();
    list.innerHTML = '';
    if (!body.notifications.length) {
      list.innerHTML = '<li class="notif-empty">No notifications.</li>';
      return;
    }
    for (const n of body.notifications) {
      const li = document.createElement('li');
      li.className = 'notif-item notif-' + n.severity + (n.readAt ? ' read' : '');
      const time = new Date(n.createdAt).toLocaleString();
      li.innerHTML =
        '<div class="notif-msg">' + n.message.replace(/</g, '&lt;') + '</div>' +
        '<div class="notif-meta"><span>' + time + '</span>' +
        (n.readAt ? '' : ' <button type="button" data-read="' + n.id + '">Mark read</button>') +
        '</div>';
      list.appendChild(li);
    }
    list.querySelectorAll('button[data-read]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await fetch('/api/notifications/' + btn.dataset.read + '/read', { method: 'POST' });
        await loadList();
        await refresh();
      });
    });
  }

  bell.addEventListener('click', async () => {
    panel.hidden = !panel.hidden;
    if (!panel.hidden) await loadList();
  });

  markAll?.addEventListener('click', async () => {
    await fetch('/api/notifications/read-all', { method: 'POST' });
    await loadList();
    await refresh();
  });

  refresh();
  setInterval(refresh, 60_000);
})();
```

- [ ] **Step 3: Add styles**

Append to `packages/server/public/style.css`:

```css
.notifications-wrap { position: relative; }
.icon-btn { background: none; border: none; cursor: pointer; font-size: 1.25rem; position: relative; }
.badge { position: absolute; top: -4px; right: -6px; background: #ef4444; color: #fff; font-size: 0.7rem; border-radius: 999px; padding: 0 6px; min-width: 16px; text-align: center; }
.notif-panel { position: absolute; right: 0; top: 110%; width: 320px; max-height: 400px; overflow-y: auto; background: #fff; border: 1px solid #e5e7eb; border-radius: 8px; box-shadow: 0 8px 24px rgba(0,0,0,0.1); z-index: 50; }
.notif-header { display: flex; justify-content: space-between; align-items: center; padding: 0.5rem 0.75rem; border-bottom: 1px solid #e5e7eb; }
.notif-item { list-style: none; padding: 0.5rem 0.75rem; border-bottom: 1px solid #f3f4f6; }
.notif-item.read { opacity: 0.6; }
.notif-meta { display: flex; justify-content: space-between; font-size: 0.8rem; color: #6b7280; margin-top: 0.25rem; }
.notif-empty { list-style: none; padding: 1rem; color: #6b7280; text-align: center; }
.notif-error .notif-msg { color: #b91c1c; }
.notif-warning .notif-msg { color: #92400e; }
```

- [ ] **Step 4: Manual smoke test**

Start the emulator and server. Seed a notification manually via the Firestore emulator UI (http://localhost:4000) on `user_notifications` with `{userId: <yours>, type: 'gemini_key_missing', severity: 'warning', message: 'Test', createdAt: <now>}`. Reload dashboard, bell shows a "1" badge, clicking opens the panel with the notification, clicking "Mark read" clears it.

- [ ] **Step 5: Commit**

```bash
git add packages/server/src/view/dashboard.tsx packages/server/public/js/dashboard.js packages/server/public/style.css
git commit -m "feat(ui): add notifications bell with unread count and panel"
```

---

## Phase 6 — Environment & rollout

### Task 17: Update `.env.example` and deploy script

**Files:**
- Modify: `.env.example`
- Modify: `scripts/deploy.sh`

- [ ] **Step 1: Update `.env.example`**

Replace the existing `GEMINI_API_KEY` block with:

```
# --------------------------------------------
# Encryption Key (Required)
# --------------------------------------------
# 32-byte random key (base64) used to encrypt per-user Gemini API keys at rest.
# Generate: openssl rand -base64 32
# Production: store in Secret Manager and inject into Cloud Run.
ENCRYPTION_KEY=

# --------------------------------------------
# Gemini API Key (DEPRECATED — no longer used by server or jobs)
# --------------------------------------------
# Per-user Gemini keys are now configured in user settings and validated on save.
# This env var is retained only as a reference; it is NOT read by runtime code.
# GEMINI_API_KEY=
```

- [ ] **Step 2: Update `scripts/deploy.sh`**

Near the Cloud Run deploy invocation(s), add `ENCRYPTION_KEY` to the `--set-secrets` / `--set-env-vars` flags. Locate lines that set secrets for the server and jobs images and add:

```bash
--set-secrets=ENCRYPTION_KEY=tldl-encryption-key:latest
```

(If secrets are already listed in a comma-separated string, append `,ENCRYPTION_KEY=tldl-encryption-key:latest` to that list. The secret must be created once in Secret Manager via `gcloud secrets create tldl-encryption-key --data-file=-` reading a `openssl rand -base64 32` payload. Document this in a short comment above the deploy command.)

Also remove any lines that inject `GEMINI_API_KEY` into Cloud Run for the server/jobs services.

- [ ] **Step 3: Typecheck and full test**

Run:
- `pnpm typecheck`
- `pnpm test`
- `pnpm build`

Expected: all PASS.

- [ ] **Step 4: Commit**

```bash
git add .env.example scripts/deploy.sh
git commit -m "chore: add ENCRYPTION_KEY; drop GEMINI_API_KEY from runtime env"
```

---

### Task 18: Verify end-to-end against the emulator

**Files:** none

- [ ] **Step 1: Start emulator + server**

Terminal 1: `pnpm emulator`
Terminal 2: `ENCRYPTION_KEY=$(openssl rand -base64 32) pnpm dev`

- [ ] **Step 2: Sign up a test user**

In a browser, go to `http://localhost:8080/signup`, create a user with the current invitation code.

- [ ] **Step 3: Confirm banner + notifications bell is empty**

Dashboard shows "Gemini API key required" banner; bell has no badge.

- [ ] **Step 4: Save an article via extension path**

Run:

```bash
curl -X POST http://localhost:8080/add \
  -H "Authorization: Bearer <rssToken-from-new-user>" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://example.com/post","title":"Test"}'
```

Article is stored as `pending`.

- [ ] **Step 5: Run the summarizer**

```bash
FIRESTORE_EMULATOR_HOST=127.0.0.1:8081 ENCRYPTION_KEY=$PREVIOUSLY_SET_KEY \
  pnpm --filter @tldl/jobs dev:summarizer
```

Expected: job logs "no Gemini key, skipped"; dashboard notification bell shows "1" with a `gemini_key_missing` notification.

- [ ] **Step 6: Configure a real Gemini key in settings**

In the dashboard, paste a working key → expect "Saved" feedback. Check Firestore emulator UI to verify `geminiApiKey` is an `{v,iv,tag,ct}` object (NOT the plaintext key).

- [ ] **Step 7: Re-run the summarizer**

Expected: the pending article gets summarized; dashboard shows the summary and the earlier notification persists as read-or-unread depending on your actions.

- [ ] **Step 8: Run the podcaster with `--force --user <userId>`**

```bash
FIRESTORE_EMULATOR_HOST=127.0.0.1:8081 ENCRYPTION_KEY=$KEY \
  pnpm --filter @tldl/jobs dev:podcaster -- --force --user <userId>
```

Expected: a digest is generated using the user's key; audio file lands in local `/tmp` (emulator storage fallback).

- [ ] **Step 9: Test invalid key path**

In settings, replace the key with `"AIza-bad"`. Save should return 400 "Invalid key" and the stored blob should remain the previous valid one. Rerun summarizer after manually forcing an article back to `pending` via the emulator UI — no new processing should happen if you then `DELETE` the key.

---

## Self-Review Summary

- **§4 User flow:** covered by Tasks 3, 7, 8, 12, 13, 15 (signup → block, configure → encrypt, backlog picked up).
- **§5 Data model:** covered by Tasks 1, 2, 3, 4, 5.
- **§6 Encryption:** Task 1.
- **§7 API:** Tasks 6, 7, 8, 9. `DELETE /api/users/config/gemini-key` is in Task 8.
- **§8 Jobs:** Tasks 10, 11, 12, 13.
- **§9 Error handling:** Task 10 (classifier) + integrations in 12, 13; dedup helper in Task 2.
- **§10 UI:** Tasks 14, 15, 16. §10.4 (failed article badges) relies on existing status-badge rendering — no separate task needed; `errorLog` is already populated and rendered on the articles page.
- **§11 Rollout:** Task 17.
- **§12 Testing:** vitest suites created/extended in Tasks 1, 2, 8, 9, 10. `summarizer.test.ts`/`podcaster.test.ts` are covered by Task 18's end-to-end verification rather than a dedicated unit test file (existing `cleanup.test.ts` pattern is followed — jobs have light test coverage by convention). If richer unit tests are desired, add a follow-up task.
- **§13 Env vars:** Task 17.

No placeholders detected. Type names are consistent: `EncryptedBlob`, `UserNotification`, `NotificationType`, `classifyGeminiError`, `createNotification`, `verifyApiKey`, `summarizeArticle(apiKey, …)`.
