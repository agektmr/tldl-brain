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
    if (typeof body.geminiApiKey !== 'string') {
      return c.json({ error: 'invalid_api_key', message: 'API key must be a string' }, 400);
    }
    const trimmed = body.geminiApiKey.trim();
    if (!trimmed) {
      return c.json({ error: 'invalid_api_key', message: 'API key cannot be empty' }, 400);
    }
    try {
      await verifyApiKey(trimmed);
    } catch (err) {
      console.error('[users] verifyApiKey failed:', err instanceof Error ? err.message : String(err));
      return c.json({ error: 'invalid_api_key', message: 'API key rejected by Gemini. Please check the key and try again.' }, 400);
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
