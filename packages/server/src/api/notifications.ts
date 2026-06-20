import { Hono } from 'hono';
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
    .where('userId', '==', userId) as FirebaseFirestore.Query;

  if (unreadOnly) {
    query = query.where('readAt', '==', null);
  }

  const snapshot = await query
    .orderBy('createdAt', 'desc')
    .limit(limit)
    .get();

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
    });

  return c.json({ notifications });
});

// GET /api/notifications/unread-count
app.get('/unread-count', async (c) => {
  const userId = c.get('userId');
  const countSnapshot = await collections.userNotifications
    .where('userId', '==', userId)
    .where('readAt', '==', null)
    .count()
    .get();
  const count = countSnapshot.data().count;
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
