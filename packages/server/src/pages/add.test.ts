import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { addRoutes } from './add.js';

// Use vi.hoisted to define mocks before vi.mock is hoisted
const { mockSourceDoc, mockSourcesWhere, mockSessionDoc } = vi.hoisted(() => ({
  mockSourceDoc: {
    set: vi.fn().mockResolvedValue(undefined),
  },
  mockSourcesWhere: vi.fn(),
  mockSessionDoc: {
    get: vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({
        userId: 'user-123',
        expiresAt: new Date(Date.now() + 86400000), // 1 day from now
      }),
    }),
  },
}));

vi.mock('../lib/firestore.js', () => {
  return {
    collections: {
      users: {
        doc: () => ({
          get: vi.fn().mockResolvedValue({
            exists: true,
            data: () => ({
              email: 'test@example.com',
              rssToken: 'test-token',
              podcastConfig: { time: '07:00', timezone: 'UTC', voice: 'Kore' },
            }),
          }),
        }),
        where: () => ({
          limit: () => ({
            get: vi.fn().mockResolvedValue({
              empty: false,
              docs: [
                {
                  id: 'user-123',
                  data: () => ({
                    email: 'test@example.com',
                    rssToken: 'test-token',
                    podcastConfig: { time: '07:00', timezone: 'UTC', voice: 'Kore' },
                  }),
                },
              ],
            }),
          }),
        }),
      },
      sources: {
        doc: () => mockSourceDoc,
        where: mockSourcesWhere,
      },
      sessions: {
        doc: () => mockSessionDoc,
      },
    },
  };
});

describe('Add Routes', () => {
  let app: Hono;

  beforeEach(() => {
    vi.clearAllMocks();
    app = new Hono();
    app.route('/add', addRoutes);

    // Default: valid session
    mockSessionDoc.get.mockResolvedValue({
      exists: true,
      data: () => ({
        userId: 'user-123',
        expiresAt: new Date(Date.now() + 86400000), // 1 day from now
      }),
    });

    // Default: no existing source found
    mockSourcesWhere.mockReturnValue({
      limit: vi.fn().mockReturnValue({
        get: vi.fn().mockResolvedValue({
          empty: true,
          docs: [],
        }),
      }),
    });
  });

  describe('GET /add', () => {
    it('should return HTML page with form', async () => {
      const res = await app.request('/add', {
        method: 'GET',
        headers: {
          Cookie: 'session=valid-session-token',
        },
      });

      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toContain('text/html');

      const html = await res.text();
      expect(html).toContain('Add to TLDL');
      expect(html).toContain('<form');
      expect(html).toContain('name="url"');
    });

    it('should prefill URL from query param', async () => {
      const res = await app.request('/add?url=https://example.com', {
        method: 'GET',
        headers: {
          Cookie: 'session=valid-session-token',
        },
      });

      expect(res.status).toBe(200);

      const html = await res.text();
      expect(html).toContain('value="https://example.com"');
    });

    it('should show success message', async () => {
      const res = await app.request('/add?success=true', {
        method: 'GET',
        headers: {
          Cookie: 'session=valid-session-token',
        },
      });

      expect(res.status).toBe(200);

      const html = await res.text();
      expect(html).toContain('Article added successfully');
    });

    it('should return 401 with invalid session token', async () => {
      // Mock invalid session
      mockSessionDoc.get.mockResolvedValueOnce({ exists: false });

      const res = await app.request('/add', {
        method: 'GET',
        headers: {
          Cookie: 'session=invalid-token',
        },
      });

      expect(res.status).toBe(401);
    });

    it('should return 401 without session cookie', async () => {
      const res = await app.request('/add', {
        method: 'GET',
      });

      expect(res.status).toBe(401);
    });
  });

  describe('POST /add', () => {
    it('should redirect with error if URL is missing', async () => {
      const res = await app.request('/add', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Cookie: 'session=valid-session-token',
        },
        body: '',
      });

      expect(res.status).toBe(302);
      expect(res.headers.get('Location')).toContain('error=');
    });

    it('should create a queued source and redirect on success', async () => {
      const res = await app.request('/add', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Cookie: 'session=valid-session-token',
        },
        body: 'url=https://example.com/article',
      });

      expect(res.status).toBe(302);
      expect(res.headers.get('Location')).toContain('success=true');
      expect(mockSourceDoc.set).toHaveBeenCalledWith(
        expect.objectContaining({
          url: 'https://example.com/article',
          status: 'queued',
        })
      );
    });

    it('should not duplicate an already saved source', async () => {
      // Mock existing source found
      mockSourcesWhere.mockReturnValue({
        limit: vi.fn().mockReturnValue({
          get: vi.fn().mockResolvedValue({
            empty: false,
            docs: [
              {
                id: 'existing-source',
                data: () => ({
                  url: 'https://example.com/article',
                  status: 'processed',
                }),
                ref: { update: vi.fn() },
              },
            ],
          }),
        }),
      });

      const res = await app.request('/add', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Cookie: 'session=valid-session-token',
        },
        body: 'url=https://example.com/article',
      });

      expect(res.status).toBe(302);
      expect(res.headers.get('Location')).toContain('success=true');
      expect(mockSourceDoc.set).not.toHaveBeenCalled();
    });

    it('should re-queue a previously failed source', async () => {
      const mockUpdate = vi.fn().mockResolvedValue(undefined);
      mockSourcesWhere.mockReturnValue({
        limit: vi.fn().mockReturnValue({
          get: vi.fn().mockResolvedValue({
            empty: false,
            docs: [
              {
                id: 'failed-source',
                data: () => ({
                  url: 'https://example.com/article',
                  status: 'failed',
                }),
                ref: { update: mockUpdate },
              },
            ],
          }),
        }),
      });

      const res = await app.request('/add', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Cookie: 'session=valid-session-token',
        },
        body: 'url=https://example.com/article',
      });

      expect(res.status).toBe(302);
      expect(res.headers.get('Location')).toContain('success=true');
      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'queued' })
      );
      expect(mockSourceDoc.set).not.toHaveBeenCalled();
    });

    it('should redirect with error for invalid URL', async () => {
      const res = await app.request('/add', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Cookie: 'session=valid-session-token',
        },
        body: 'url=not-a-valid-url',
      });

      expect(res.status).toBe(302);
      expect(res.headers.get('Location')).toContain('error=');
    });
  });
});
