import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
import type { AppVariables } from '../types.js';

const { mockUserDoc, mockArticleDoc, mockUserArticleDoc, fetchMock } = vi.hoisted(() => ({
  mockUserDoc: { get: vi.fn() },
  mockArticleDoc: { set: vi.fn().mockResolvedValue(undefined) },
  mockUserArticleDoc: { set: vi.fn().mockResolvedValue(undefined) },
  fetchMock: vi.fn(),
}));

vi.mock('../firestore.js', () => ({
  collections: {
    users: { doc: () => mockUserDoc },
    articles: { doc: () => mockArticleDoc },
    userArticles: { doc: () => mockUserArticleDoc },
  },
}));

vi.stubGlobal('fetch', fetchMock);

const { handleResendWebhook } = await import('./resend.js');

function makeApp() {
  const app = new Hono<{ Variables: AppVariables }>();
  app.post('/hook', async (c) => {
    const payload = (await c.req.json()) as Record<string, unknown>;
    return handleResendWebhook(c, 'user-1', payload);
  });
  return app;
}

function makePayload(data: Record<string, unknown>) {
  return { type: 'email.received', data };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockUserDoc.get.mockResolvedValue({
    data: () => ({
      webhookProviders: { resend: { config: { apiKey: 're_test' } } },
    }),
  });
});

describe('handleResendWebhook', () => {
  it('converts HTML body to Markdown and stores as fullText with status pending', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        html: '<article><h1>Hello</h1><p>World <a href="https://x.test">link</a>.</p></article>',
        text: undefined,
      }),
    });

    const res = await makeApp().request('/hook', {
      method: 'POST',
      body: JSON.stringify(makePayload({
        subject: 'Issue #1',
        from: 'news@example.com',
        email_id: 'em-123',
      })),
    });

    expect(res.status).toBe(200);
    expect(mockArticleDoc.set).toHaveBeenCalledTimes(1);
    const written = mockArticleDoc.set.mock.calls[0][0];
    expect(written.status).toBe('pending');
    expect(written.title).toBe('Issue #1');
    expect(written.hostname).toBe('example.com');
    expect(typeof written.fullText).toBe('string');
    expect(written.fullText).toContain('Hello');
    expect(written.fullText).toMatch(/\[link\]\(https:\/\/x\.test\/?/);
    expect(written.summary).toBeUndefined();
  });

  it('uses text body as-is when html is missing', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ text: 'Plain text newsletter body.' }),
    });

    const res = await makeApp().request('/hook', {
      method: 'POST',
      body: JSON.stringify(makePayload({
        subject: 'Plain',
        from: 'news@example.com',
        email_id: 'em-124',
      })),
    });

    expect(res.status).toBe(200);
    const written = mockArticleDoc.set.mock.calls[0][0];
    expect(written.fullText).toBe('Plain text newsletter body.');
    expect(written.status).toBe('pending');
  });

  it('returns ignored empty_body when no content is present', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({}),
    });

    const res = await makeApp().request('/hook', {
      method: 'POST',
      body: JSON.stringify(makePayload({
        subject: 'Empty',
        from: 'news@example.com',
        email_id: 'em-125',
      })),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ status: 'ignored', reason: 'empty_body' });
    expect(mockArticleDoc.set).not.toHaveBeenCalled();
  });
});
