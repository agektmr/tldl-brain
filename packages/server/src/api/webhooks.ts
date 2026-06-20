import { Hono } from 'hono';
import { svixVerifyMiddleware, webhookIdempotencyMiddleware } from '../lib/webhook.js';
import { WEBHOOK_PROVIDERS } from '../lib/webhook-providers/index.js';
import type { AppVariables } from '../lib/types.js';

const app = new Hono<{ Variables: AppVariables }>();

// POST /api/webhooks/:provider/:userId
app.post(
  '/:provider/:userId',
  svixVerifyMiddleware,
  webhookIdempotencyMiddleware(),
  async (c) => {
    const provider = c.req.param('provider');
    const userId = c.get('userId');
    const payload = c.get('webhookPayload') as Record<string, unknown>;

    const meta = WEBHOOK_PROVIDERS[provider];
    if (!meta) {
      console.log('[webhook] unknown provider', provider);
      return c.json({ status: 'ignored', reason: 'unknown_provider' }, 200);
    }

    return meta.handler(c, userId, payload);
  }
);

export { app as webhookRoutes };
