import { Hono } from 'hono';
import { authMiddleware } from '../lib/auth.js';
import { collections } from '../lib/firestore.js';
import type { Source } from '@tldl/shared';
import type { AppVariables } from '../lib/types.js';

const app = new Hono<{ Variables: AppVariables }>();

// GET /api/sources - list the current user's sources with status (newest first)
app.get('/', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const limit = Math.min(parseInt(c.req.query('limit') || '50', 10) || 50, 200);
  const status = c.req.query('status');

  let query = collections.sources
    .where('userId', '==', userId)
    .orderBy('queuedAt', 'desc')
    .limit(limit);
  if (status) {
    query = collections.sources
      .where('userId', '==', userId)
      .where('status', '==', status)
      .orderBy('queuedAt', 'desc')
      .limit(limit);
  }

  const snapshot = await query.get();
  const sources = snapshot.docs.map((doc) => {
    const data = doc.data() as Omit<Source, 'id'>;
    const toIso = (v: unknown) =>
      v instanceof Date ? v.toISOString() : v ? (v as { toDate(): Date }).toDate().toISOString() : undefined;
    return {
      id: doc.id,
      url: data.url,
      title: data.title,
      hostname: data.hostname,
      status: data.status,
      filePath: data.filePath,
      errorLog: data.errorLog,
      queuedAt: toIso(data.queuedAt),
      fetchedAt: toIso(data.fetchedAt),
      processedAt: toIso(data.processedAt),
    };
  });

  return c.json({ sources });
});

export { app as sourcesRoutes };
