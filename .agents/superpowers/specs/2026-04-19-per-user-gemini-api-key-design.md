# Per-User Gemini API Key — Design

- **Date:** 2026-04-19
- **Status:** Draft for review
- **Scope:** Server (`@tldl/server`), Jobs (`@tldl/jobs`), Shared (`@tldl/shared`), Dashboard UI

## 1. Summary

Shift Gemini API costs from the TLDL operator to individual users by requiring each user to configure their own Gemini API key in settings. The global `GEMINI_API_KEY` env var is removed from all runtime code paths. Missing or invalid keys cause that user's work to be skipped (never hard-failed), and every skip produces an in-app notification so users can self-diagnose. A new lightweight notification system makes all job/API failures visible to the affected user.

## 2. Goals

- Every Gemini call (summarization, scripting, TTS) is made with the affected user's own API key.
- Keys are encrypted at rest in Firestore.
- Users can sign up without a key; processing is paused until they configure one.
- Invalid keys are caught at save time (validation test call), not at job time.
- Any job or API error that affects a user is surfaced in-app via a notifications feed.

## 3. Non-Goals

- No automated key rotation (manual via future version bump).
- No admin override / fallback to a system Gemini key.
- No email, push, or webhook delivery of notifications — in-app only.
- No per-feature keys (one user key covers summarize, script, and TTS).
- No server-driven migration script for existing users — they configure keys themselves after deploy.

## 4. User Flow

1. **Signup** — account is created; no key yet. Dashboard shows a prominent banner: "Gemini API key required."
2. **Save article** — the extension or UI calls `/add`. The article is stored with `status: 'pending'`; `UserArticle` is `pending`. The summarizer will skip this user's articles until a key is set.
3. **Configure key** — user pastes their Gemini key in Settings. The server validates with a lightweight test call, encrypts it, and stores it on `User`.
4. **Backlog processed** — the next summarizer run (hourly) picks up the user's pending articles.
5. **Episode generated** — the podcaster runs at the user's scheduled hour, using their key for scripting and TTS.
6. **On any failure** — a `user_notification` is created. The user sees it via a bell icon on the dashboard.

## 5. Data Model

### 5.1 `User` — additive fields only

```typescript
interface User {
  // …existing fields
  geminiApiKey?: EncryptedBlob;     // Absent until the user configures a key
  geminiKeyValidatedAt?: Date;      // Set when the last save validated successfully
}
```

### 5.2 `EncryptedBlob` (shared)

```typescript
interface EncryptedBlob {
  v: number;   // Encryption key version, starts at 1
  iv: string;  // Base64, 12 random bytes per encryption
  tag: string; // Base64, 16-byte GCM authentication tag
  ct: string;  // Base64 ciphertext
}
```

### 5.3 New collection: `/user_notifications/{notificationId}`

```typescript
type NotificationType =
  | 'gemini_key_missing'
  | 'gemini_key_invalid'
  | 'summarization_failed'
  | 'podcast_failed'
  | 'tts_failed'
  | 'quota_exceeded'
  | 'generic_error';

type NotificationSeverity = 'info' | 'warning' | 'error';

interface UserNotification {
  id: string;
  userId: string;
  type: NotificationType;
  severity: NotificationSeverity;
  message: string;                        // Human-readable
  context?: Record<string, string>;       // e.g. { articleId, digestId, hostname }
  createdAt: Date;
  readAt?: Date;                          // Null until the user marks it read
}
```

### 5.4 Firestore indexes (`firestore.indexes.json`)

- `user_notifications`: `(userId ASC, createdAt DESC)`
- `user_notifications`: `(userId ASC, readAt ASC, createdAt DESC)` — for unread queries

Existing `user_articles` indexes are sufficient for the grouped-by-user summarizer loop.

## 6. Encryption Module

### 6.1 Location

`packages/shared/src/crypto.ts` — shared so the server (validate & store on save) and the jobs (decrypt at runtime) use the same implementation.

### 6.2 API

```typescript
export function encrypt(plaintext: string): EncryptedBlob;
export function decrypt(blob: EncryptedBlob): string;
export class EncryptionError extends Error {}
```

### 6.3 Implementation

- Algorithm: AES-256-GCM via Node's built-in `node:crypto` (no new deps).
- Key: 32 bytes, base64-encoded in the `ENCRYPTION_KEY` env var, loaded once at module init; missing env var throws `EncryptionError` on first `encrypt`/`decrypt` call.
- IV: 12 random bytes per encryption (`crypto.randomBytes(12)`).
- Current key version: `1`. `decrypt` switches on `blob.v` so a future version (e.g., `2`) can be added without breaking existing data.
- No plaintext is ever logged. `EncryptionError` messages contain no secret material.

### 6.4 Env var handling

- Added to `.env.example` with generation instructions: `openssl rand -base64 32`.
- Production: stored in Google Secret Manager; injected into Cloud Run as `ENCRYPTION_KEY` (documented in `scripts/deploy.sh`).
- Tests: a fixed deterministic test key is set in `vitest` setup.

## 7. API Changes

### 7.1 `GET /api/users/config`

Response gains two fields. The key itself is never returned.

```typescript
{
  podcastConfig: { ... },
  hasGeminiApiKey: boolean,
  geminiKeyValidatedAt?: string   // ISO string if ever validated
}
```

### 7.2 `PUT /api/users/config`

`UpdateConfigRequest` gains an optional `geminiApiKey: string` (plaintext, authenticated user only).

On receipt:

1. Format check: non-empty; reject obviously malformed values.
2. Validation call: `ai.models.generateContent({ model: SUMMARIZATION_MODEL, contents: 'ping', config: { maxOutputTokens: 1 } })`. Any 401/403/`API_KEY_INVALID` → return `400 { error: 'invalid_api_key', message: <gemini message> }`.
3. On success: `encrypt()` and store on `User.geminiApiKey`; set `geminiKeyValidatedAt = now`.

### 7.3 `DELETE /api/users/config/gemini-key` (new)

Clears `User.geminiApiKey` and `geminiKeyValidatedAt`. The user returns to the "no key" state.

### 7.4 Notifications API — new file `packages/server/src/api/notifications.ts`

All require `authMiddleware`. Mounted in `packages/server/src/index.ts`.

| Method | Path                                       | Description                           |
|--------|--------------------------------------------|---------------------------------------|
| GET    | `/api/notifications?unreadOnly=&limit=50` | List user's notifications (paginated) |
| GET    | `/api/notifications/unread-count`         | Return unread count for badge         |
| POST   | `/api/notifications/:id/read`             | Mark one notification as read         |
| POST   | `/api/notifications/read-all`             | Mark all as read                      |
| DELETE | `/api/notifications/:id`                  | Hard delete                           |

### 7.5 Inline summarizer (`packages/server/src/lib/gemini.ts`)

`summarizeArticle(title, hostname, fullText)` is changed to `summarizeArticle(apiKey, title, hostname, fullText)`. The `getAI()` singleton is removed; each call constructs its client with the provided key.

The only caller today is `packages/server/src/api/articles.ts:240` — the inline path triggered when the extension `/add`s an article with pre-fetched `body.content` (used for x.com). That call site changes as follows:

- If `user.geminiApiKey` is absent → skip inline summarization entirely; the article is stored as `pending` and the summarizer job will handle it (which will itself create a `gemini_key_missing` notification).
- If present → `decrypt()` the user's key, pass it to `summarizeArticle`. Errors from `summarizeArticle` are classified per §9.2: key errors mark the article `pending` (to let the job retry with notification bookkeeping); transient 5xx falls back to `pending` with no notification.
- The key is never logged or echoed in the `/add` response.

## 8. Job Changes

### 8.1 `packages/jobs/src/lib/gemini.ts`

The module-level `const ai = new GoogleGenAI(...)` is removed. A `createClient(apiKey)` factory is added. Public functions accept an `apiKey` as the first argument:

```typescript
export async function summarizeArticle(apiKey, title, hostname, fullText)
export async function generatePodcastScript(apiKey, summaries, language)
export async function generateAudio(apiKey, script, language)
// generateShowNotes stays pure — no apiKey.
```

### 8.2 `packages/jobs/src/summarizer.ts`

Loop changes from a flat "fetch 50 pending articles globally" to "fetch pending user_articles grouped by userId." For each user:

1. Load `User`; decrypt `geminiApiKey`.
   - Absent → `createNotification(userId, 'gemini_key_missing', …)` (deduped, see §9); skip this user's batch.
   - Decrypt throws → `createNotification(userId, 'gemini_key_invalid', …)`; skip.
2. For each of the user's pending articles:
   - Scrape (shared, unchanged).
   - Call `summarizeArticle(userKey, …)`.
   - Errors are classified (§9) and turned into notifications; the article is marked `failed` with `errorLog` set.

**Shared summary cache is preserved.** The first user with a valid key who processes a given shared `Article` populates `Article.summary` (and `Article.tags`); subsequent users with or without their own key still benefit from the cached summary at the `Article` level. A user without a key still cannot get a *podcast* — podcast generation consumes their own key.

### 8.3 `packages/jobs/src/podcaster.ts`

For each user scheduled for the current hour:

1. Decrypt the user's key; missing/invalid → notification, skip user.
2. Call `generatePodcastScript(userKey, …)` then `generateAudio(userKey, …)`.
3. Any failure produces a `podcast_failed` or `tts_failed` notification with `context.date`. No partial `DailyDigest` is written.
4. `--force` bypasses schedule but still enforces the per-user key.

## 9. Error Handling & Notifications

### 9.1 Single helper — `packages/shared/src/notifications.ts`

```typescript
export async function createNotification(
  db: Firestore,
  userId: string,
  type: NotificationType,
  message: string,
  options?: { severity?: NotificationSeverity; context?: Record<string, string> }
): Promise<void>
```

**Dedup rule:** if an *unread* notification of the same `type` exists for this `userId` within the last 6 hours, update its `createdAt` in place instead of creating a new document. (This prevents a single broken key from producing dozens of notifications per hour.)

### 9.2 Gemini error classification — `packages/jobs/src/lib/gemini-errors.ts`

Maps `@google/genai` errors to notification types.

| Gemini condition                    | Notification type      | Retry? |
|-------------------------------------|------------------------|--------|
| HTTP 400 `API_KEY_INVALID`, 401, 403 | `gemini_key_invalid`   | No     |
| HTTP 429 (quota / rate limit)       | `quota_exceeded`       | No     |
| HTTP 5xx / network                  | `summarization_failed` / `podcast_failed` / `tts_failed` (by call site) | Yes — 2× exponential backoff, then fail |
| Any other unknown                   | `generic_error`        | No     |

### 9.3 Article-level error log

`Article.errorLog` retains its current semantics — a per-article record of what went wrong. Notifications are the *user-facing* surface; `errorLog` remains for debugging.

## 10. UI Changes

### 10.1 Settings — new "Gemini API Key" card

- `input type="password"` with show/hide toggle.
- Status indicator:
  - **Red** — "Not configured. Processing is paused."
  - **Green** — "Configured • validated on {date}".
- Buttons: **Save** (validates → encrypts → stores), **Remove**.
- Help text with link to `https://aistudio.google.com/apikey`.
- Inline save feedback: "Validating…" → "Saved" / "Invalid key: {message}".

### 10.2 Dashboard banner

When `!user.hasGeminiApiKey`, a prominent yellow/red banner at the top of the dashboard: "Your Gemini API key is required to summarize articles and generate podcasts. [Configure now →]".

### 10.3 Notifications panel

- Bell icon in the dashboard header with unread-count badge (uses `GET /api/notifications/unread-count`).
- Dropdown panel lists recent notifications: severity icon, message, timestamp, "mark read" action.
- Notifications with `context.articleId` link to the article page; `context.digestId` link to the episode page.
- "Mark all as read" button.

### 10.4 Articles / Episodes pages

- Failed articles keep their existing red status badge; hover/tap reveals `Article.errorLog`.
- No new routes or structural changes.

### 10.5 Framework

Follows existing Hono JSX patterns in `packages/server/src/view/` and `src/pages/`. No framework change, no SPA introduction.

## 11. Rollout

- `geminiApiKey` is additive and optional → no data migration needed.
- Server and jobs deploy together.
- On first run after deploy, every existing user hits `gemini_key_missing` and receives one notification. No articles are lost; they stay `pending` until users configure a key.
- TLDL's invite-only scale makes a one-off migration script unnecessary.

## 12. Testing

**Vitest suites to add or extend:**

- `packages/shared/src/crypto.test.ts` — encrypt/decrypt round-trip; tampered ciphertext throws; wrong key throws; unknown `v` throws; missing env var throws.
- `packages/shared/src/notifications.test.ts` — dedup within 6h; no dedup across different `type`s; no dedup after `readAt` is set.
- `packages/server/src/api/users.test.ts` — `PUT /api/users/config` with valid key (mock Gemini 200) stores an encrypted blob; with invalid key (mock 401) returns 400 and stores nothing; `DELETE` clears.
- `packages/server/src/api/notifications.test.ts` — list, unread-count, mark-read, delete; cross-user isolation via `authMiddleware`.
- `packages/jobs/src/summarizer.test.ts` — user without key → notification + skip; user with valid key → summarizes and caches to `Article`; user with 401 → `failed` + notification; 6h dedup.
- `packages/jobs/src/podcaster.test.ts` — missing/invalid key → notification + skip, no digest written; TTS failure → `tts_failed` notification, no partial digest.

## 13. Environment Variables

Additions to `.env.example` and `scripts/deploy.sh`:

| Variable          | Required | Description                                                |
|-------------------|----------|------------------------------------------------------------|
| `ENCRYPTION_KEY` | Yes      | Base64 32-byte key for AES-GCM. Generate: `openssl rand -base64 32`. Store in Secret Manager; inject into Cloud Run. |

`GEMINI_API_KEY` is **no longer required** by server or jobs after this change. It may be kept in `.env.example` only as a legacy admin convenience with a deprecation note, or removed.

## 14. Open Questions / Future Work

- **Key rotation:** `EncryptedBlob.v` enables rotation but no rotation path is implemented here. A future `v: 2` deploy would decrypt with either version and re-encrypt on next write.
- **Notification retention:** no automatic cleanup. If the collection grows large, a future change to `cleanup.ts` can prune notifications older than 90 days.
- **Rate-limit visibility:** `quota_exceeded` notifications tell the user "you hit your Gemini quota" but do not currently suggest upgrading or retry timing. Could be enhanced later.
