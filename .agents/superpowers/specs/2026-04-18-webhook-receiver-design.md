# Generic Webhook Receiver Module

**Date:** 2026-04-18
**Status:** Design

## Context

TLDL needs a webhook receiver so external services can push content into the system. The first use case is inbound email via Resend: the email body is saved directly as an article with status `summarized`, so the podcaster generates audio from it without the summarizer job.

The module follows the same architecture as Resend webhooks (Svix signature verification, typed events, idempotency) but is designed to be provider-agnostic.

## Architecture

```
External Service (e.g., Resend)
        |
        v
POST /api/webhooks/:userId
        |
        v
  svixVerifyMiddleware         <- verifies svix-id/timestamp/signature
        |
        v
  webhookIdempotencyMiddleware <- dedup by svix-id in Firestore
        |
        v
  Handler: parse event type, save email body as article
```

## Route

```
POST /api/webhooks/:userId
```

- No session/bearer auth required — verification is via Svix signatures
- `:userId` identifies which user's account receives the article
- Copyable URL displayed in the Settings section of the dashboard (same pattern as RSS Feed URL)

## Files to Create

| File | Purpose |
|------|---------|
| `packages/server/src/lib/webhook.ts` | Svix verification middleware + idempotency middleware |
| `packages/server/src/api/webhooks.ts` | Route definition + email.received handler |

## Files to Modify

| File | Change |
|------|--------|
| `packages/server/src/index.ts` | Mount `/api/webhooks` route |
| `packages/server/src/lib/firestore.ts` | Add `webhookEvents` collection ref |
| `packages/shared/src/types.ts` | Add `WebhookEvent` interface |
| `packages/server/src/view/dashboard.tsx` | Add webhook URL with copy button in Settings section |
| `packages/server/src/pages/dashboard.tsx` | Pass `baseUrl` (already available) for webhook URL construction |

## Component Details

### `lib/webhook.ts` — Middleware

#### `svixVerifyMiddleware(secretEnvVar: string)`

Hono middleware factory for Svix signature verification.

- Takes env var name for the signing secret (e.g., `RESEND_WEBHOOK_SECRET`)
- Reads raw request body before any JSON parsing (critical for signature integrity)
- Extracts `svix-id`, `svix-timestamp`, `svix-signature` headers
- Verifies via `svix` library: `new Webhook(secret).verify(rawBody, headers)`
- On success: sets parsed payload on Hono context as `webhookPayload`
- On failure: returns `400 { error: "Invalid webhook signature" }`

#### `webhookIdempotencyMiddleware`

Hono middleware that prevents duplicate event processing.

- Reads `svix-id` header
- Checks `webhook_events` Firestore collection for existing document
- If exists: returns `200 { status: "already_processed" }`
- If new: stores `{ id, provider, eventType, processedAt }`, continues to handler

### `api/webhooks.ts` — Route & Handler

#### `POST /api/webhooks/:userId`

1. Look up user by `:userId` document ID in Firestore
2. If user not found: return `200 { status: "ignored" }` (no info leakage)
3. Apply `svixVerifyMiddleware('RESEND_WEBHOOK_SECRET')`
4. Apply `webhookIdempotencyMiddleware`
5. Read `type` field from webhook payload
6. If `type !== "email.received"`: return `200 { status: "ignored" }`
7. For `email.received`:
   - Create `Article`:
     - `title`: email subject
     - `summary`: email body (plain text or HTML stripped to text)
     - `url`: `email://{svixId}` (synthetic identifier)
     - `canonicalUrl`: same as `url`
     - `urlHash`: SHA-256 of `url`
     - `hostname`: sender's email domain
     - `status`: `'summarized'` (skips summarizer, podcaster picks it up)
     - `addedAt`: now
   - Create `UserArticle`: `{ userId, articleId, status: 'pending', addedAt: now }`
   - Return `200 { status: "processed", articleId }`

### Settings UI — Webhook URL

Add a "Webhook URL" field in the Settings section of the dashboard, below the existing "RSS Feed URL" field. Same pattern: read-only input + Copy button.

```
Webhook URL
┌──────────────────────────────────────────────────┬────────┐
│ https://tldl.agektmr.com/api/webhooks/{userId}   │  Copy  │
└──────────────────────────────────────────────────┴────────┘
```

The `baseUrl` is already computed in `pages/dashboard.tsx` and passed to the view. The webhook URL is `{baseUrl}/api/webhooks/{user.id}`.

## Data Model

### `webhook_events/{svixId}` (new collection)

```typescript
interface WebhookEvent {
  id: string;         // svix-id header value
  provider: string;   // e.g., "resend"
  eventType: string;  // e.g., "email.received"
  processedAt: Date;
}
```

Write-once documents. Can be cleaned up by the existing cleanup job after 7 days.

## Dependencies

| Package | Install in | Purpose |
|---------|-----------|---------|
| `svix` | `packages/server` | Webhook signature verification |

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `RESEND_WEBHOOK_SECRET` | Yes | Signing secret from Resend dashboard |

Pattern for future providers: `{PROVIDER}_WEBHOOK_SECRET`.

## Security

- **Svix signature verification** ensures requests are from the configured provider
- **Idempotency** prevents duplicate article creation from retries
- **No info leakage**: unknown users return 200, not 404
- **Raw body preservation**: must read body as text before JSON parsing for signature verification
- **Optional**: IP allowlist for Resend IPs (44.228.126.217, 50.112.21.217, 52.24.126.164, 54.148.139.208)

## Verification Plan

1. Unit tests for `svixVerifyMiddleware` — valid signature, invalid signature, missing headers
2. Unit tests for idempotency middleware — new event passes through, duplicate event short-circuits
3. Unit tests for email.received handler — valid email creates article with `summarized` status, unknown user returns 200
4. Integration test with Firestore emulator — full flow: webhook POST -> article + user_article created
5. Manual test: `curl` with crafted Svix-signed payload against local server
6. UI verification: webhook URL appears in Settings section with working copy button
