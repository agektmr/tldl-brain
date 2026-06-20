import type { Context, Next } from 'hono';
import { Webhook } from 'svix';
import { collections } from './firestore.js';
import type { AppVariables } from './types.js';

type AppContext = Context<{ Variables: AppVariables }>;

/**
 * Hono middleware for Svix webhook signature verification.
 * Looks up the user's webhookSecret from Firestore using :userId param.
 *
 * On success, sets the parsed payload on context as 'webhookPayload'.
 * On failure, returns 400.
 */
export async function svixVerifyMiddleware(c: AppContext, next: Next): Promise<Response | void> {
  const userId = c.req.param('userId');
  console.log('[webhook] svixVerify start', { userId });
  const userDoc = await collections.users.doc(userId).get();
  if (!userDoc.exists) {
    console.log('[webhook] svixVerify: user not found', userId);
    return c.json({ status: 'ignored' }, 200);
  }

  const userData = userDoc.data() || {};
  const provider = c.req.param('provider');
  const providerEntry =
    (provider && (userData.webhookProviders as Record<string, { webhookSecret?: string }> | undefined)?.[provider]) || undefined;
  const secret = providerEntry?.webhookSecret || (userData.webhookSecret as string | undefined);
  if (!secret) {
    console.log('[webhook] svixVerify: no secret configured', { userId, provider });
    return c.json({ error: 'Webhook secret not configured' }, 400);
  }

  c.set('userId', userId);

  const svixId = c.req.header('svix-id');
  const svixTimestamp = c.req.header('svix-timestamp');
  const svixSignature = c.req.header('svix-signature');

  if (!svixId || !svixTimestamp || !svixSignature) {
    return c.json({ error: 'Missing webhook headers' }, 400);
  }

  // Read raw body for signature verification (must be unmodified)
  const rawBody = await c.req.text();

  try {
    const wh = new Webhook(secret);
    const payload = wh.verify(rawBody, {
      'svix-id': svixId,
      'svix-timestamp': svixTimestamp,
      'svix-signature': svixSignature,
    });
    console.log('[webhook] svixVerify: signature OK', { userId, payloadType: (payload as Record<string, unknown>)?.type });
    c.set('webhookPayload', payload as Record<string, unknown>);
  } catch (err) {
    console.log('[webhook] svixVerify: signature FAILED', { userId, err: (err as Error)?.message });
    return c.json({ error: 'Invalid webhook signature' }, 400);
  }

  await next();
}

/**
 * Hono middleware that prevents duplicate webhook event processing.
 * Checks the svix-id against the webhook_events Firestore collection.
 * If already processed, returns 200. Otherwise stores the event and continues.
 */
export function webhookIdempotencyMiddleware() {
  return async (c: AppContext, next: Next): Promise<Response | void> => {
    const provider = c.req.param('provider') || 'unknown';
    const svixId = c.req.header('svix-id');
    console.log('[webhook] idempotency start', { provider, svixId });
    if (!svixId) {
      return c.json({ error: 'Missing svix-id header' }, 400);
    }

    // Firestore document IDs cannot contain '/'. Sanitize defensively.
    const docId = svixId.replace(/\//g, '_');

    try {
      const existing = await collections.webhookEvents.doc(docId).get();
      if (existing.exists) {
        console.log('[webhook] idempotency: already_processed', { svixId });
        return c.json({ status: 'already_processed' }, 200);
      }

      const payload = c.get('webhookPayload');
      await collections.webhookEvents.doc(docId).set({
        id: svixId,
        provider,
        eventType: (payload?.type as string) || 'unknown',
        processedAt: new Date(),
      });
      console.log('[webhook] idempotency: stored event, calling next', { svixId });
    } catch (err) {
      console.log('[webhook] idempotency: ERROR', { svixId, err: (err as Error)?.message });
      return c.json({ error: 'Idempotency check failed' }, 500);
    }

    await next();
    console.log('[webhook] idempotency: next returned', { svixId });
  };
}
