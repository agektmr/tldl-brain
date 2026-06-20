import { Hono } from 'hono';
import { collections } from '../lib/firestore.js';
import { authMiddleware } from '../lib/auth.js';
import type { AppVariables } from '../lib/types.js';

const app = new Hono<{ Variables: AppVariables }>();

// PUT /api/episodes/:id/favorite - Toggle favorite status
app.put('/:id/favorite', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const digestId = c.req.param('id');
  const body = await c.req.json<{ isFavorite: boolean }>();

  const digestDoc = await collections.dailyDigests.doc(digestId).get();

  if (!digestDoc.exists) {
    return c.json({ error: 'Episode not found' }, 404);
  }

  const data = digestDoc.data();
  if (data?.userId !== userId) {
    return c.json({ error: 'Episode not found' }, 404);
  }

  await collections.dailyDigests.doc(digestId).update({
    isFavorite: !!body.isFavorite,
  });

  return c.json({ success: true, isFavorite: !!body.isFavorite });
});

export { app as episodesApiRoutes };
