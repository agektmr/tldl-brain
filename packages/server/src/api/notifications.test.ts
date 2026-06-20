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
    count: vi.fn(() => ({
      get: vi.fn().mockResolvedValue({ data: () => ({ count: docs.length }) }),
    })),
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
