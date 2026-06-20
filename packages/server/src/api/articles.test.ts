import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { articlesRoutes } from './articles.js';

// Use vi.hoisted to define mocks before vi.mock is hoisted
const {
  mockArticleDoc,
  mockUserArticleDoc,
  mockArticlesWhere,
  mockUserArticlesWhere,
} = vi.hoisted(() => ({
  mockArticleDoc: {
    set: vi.fn().mockResolvedValue(undefined),
    get: vi.fn(),
    delete: vi.fn().mockResolvedValue(undefined),
  },
  mockUserArticleDoc: {
    set: vi.fn().mockResolvedValue(undefined),
    get: vi.fn(),
    delete: vi.fn().mockResolvedValue(undefined),
    ref: { delete: vi.fn().mockResolvedValue(undefined) },
  },
  mockArticlesWhere: vi.fn(),
  mockUserArticlesWhere: vi.fn(),
}));

vi.mock('../lib/firestore.js', () => {
  return {
    collections: {
      users: {
        where: () => ({
          limit: () => ({
            get: vi.fn().mockResolvedValue({
              empty: false,
              docs: [
                {
                  id: 'user-123',
                  data: () => ({
                    rssToken: 'test-token',
                    podcastConfig: { time: '07:00', timezone: 'UTC', voice: 'Kore' },
                  }),
                },
              ],
            }),
          }),
        }),
      },
      articles: {
        doc: () => mockArticleDoc,
        where: mockArticlesWhere,
      },
      userArticles: {
        doc: () => mockUserArticleDoc,
        where: mockUserArticlesWhere,
      },
      sessions: {
        doc: () => ({
          get: vi.fn().mockResolvedValue({ exists: false }),
          set: vi.fn().mockResolvedValue(undefined),
          delete: vi.fn().mockResolvedValue(undefined),
        }),
      },
    },
    db: {},
  };
});

describe('Articles Routes', () => {
  let app: Hono;

  beforeEach(() => {
    vi.clearAllMocks();
    app = new Hono();
    app.route('/api/articles', articlesRoutes);

    // Default mock for userArticles.where (empty)
    mockUserArticlesWhere.mockReturnValue({
      where: vi.fn().mockReturnValue({
        limit: vi.fn().mockReturnValue({
          get: vi.fn().mockResolvedValue({
            empty: true,
            docs: [],
          }),
        }),
      }),
      count: vi.fn().mockReturnValue({
        get: vi.fn().mockResolvedValue({
          data: () => ({ count: 0 }),
        }),
      }),
      orderBy: vi.fn().mockReturnValue({
        offset: vi.fn().mockReturnValue({
          limit: vi.fn().mockReturnValue({
            get: vi.fn().mockResolvedValue({
              empty: true,
              docs: [],
            }),
          }),
        }),
        limit: vi.fn().mockReturnValue({
          get: vi.fn().mockResolvedValue({
            empty: true,
            docs: [],
          }),
        }),
      }),
    });

    // Default mock for articles.where (no existing article)
    mockArticlesWhere.mockReturnValue({
      limit: vi.fn().mockReturnValue({
        get: vi.fn().mockResolvedValue({
          empty: true,
          docs: [],
        }),
      }),
      get: vi.fn().mockResolvedValue({
        docs: [],
      }),
    });
  });

  describe('GET /api/articles', () => {
    it('should return 401 without auth header', async () => {
      const res = await app.request('/api/articles', {
        method: 'GET',
      });

      expect(res.status).toBe(401);
    });

    it('should return empty list when no articles', async () => {
      const res = await app.request('/api/articles', {
        method: 'GET',
        headers: { Authorization: 'Bearer test-token' },
      });

      expect(res.status).toBe(200);

      const body = await res.json();
      expect(body).toHaveProperty('articles');
      expect(body.articles).toEqual([]);
    });

    it('should return list of articles with valid token', async () => {
      // Mock userArticles query with count and pagination
      mockUserArticlesWhere.mockReturnValue({
        count: vi.fn().mockReturnValue({
          get: vi.fn().mockResolvedValue({
            data: () => ({ count: 2 }),
          }),
        }),
        orderBy: vi.fn().mockReturnValue({
          offset: vi.fn().mockReturnValue({
            limit: vi.fn().mockReturnValue({
              get: vi.fn().mockResolvedValue({
                empty: false,
                docs: [
                  {
                    id: 'ua-1',
                    data: () => ({
                      userId: 'user-123',
                      articleId: 'article-1',
                      status: 'pending',
                      addedAt: { toDate: () => new Date() },
                    }),
                  },
                  {
                    id: 'ua-2',
                    data: () => ({
                      userId: 'user-123',
                      articleId: 'article-2',
                      status: 'podcasted',
                      addedAt: { toDate: () => new Date() },
                    }),
                  },
                ],
              }),
            }),
          }),
        }),
      });

      // Mock articles batch fetch
      mockArticlesWhere.mockReturnValue({
        get: vi.fn().mockResolvedValue({
          docs: [
            {
              id: 'article-1',
              data: () => ({
                url: 'https://example.com/1',
                canonicalUrl: 'https://example.com/1',
                urlHash: 'hash1',
                title: 'Article 1',
                hostname: 'example.com',
                status: 'pending',
                addedAt: { toDate: () => new Date() },
              }),
            },
            {
              id: 'article-2',
              data: () => ({
                url: 'https://example.com/2',
                canonicalUrl: 'https://example.com/2',
                urlHash: 'hash2',
                title: 'Article 2',
                hostname: 'example.com',
                status: 'summarized',
                summary: 'A summary',
                addedAt: { toDate: () => new Date() },
              }),
            },
          ],
        }),
      });

      const res = await app.request('/api/articles', {
        method: 'GET',
        headers: { Authorization: 'Bearer test-token' },
      });

      expect(res.status).toBe(200);

      const body = await res.json();
      expect(body).toHaveProperty('articles');
      expect(Array.isArray(body.articles)).toBe(true);
      expect(body.articles).toHaveLength(2);
      expect(body.articles[0]).toHaveProperty('userStatus');
    });
  });

  describe('POST /api/articles', () => {
    it('should create a new article', async () => {
      const res = await app.request('/api/articles', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer test-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: 'https://example.com/new-article',
          title: 'New Article',
        }),
      });

      expect(res.status).toBe(201);

      const body = await res.json();
      expect(body).toHaveProperty('id');
      expect(body.url).toBe('https://example.com/new-article');
      expect(body.title).toBe('New Article');
      expect(body.hostname).toBe('example.com');
      expect(body.status).toBe('pending');
      expect(body.userStatus).toBe('pending');
      expect(body.isNew).toBe(true);

      // Should have created both article and userArticle
      expect(mockArticleDoc.set).toHaveBeenCalled();
      expect(mockUserArticleDoc.set).toHaveBeenCalled();
    });

    it('should link to existing article if URL already exists', async () => {
      // Mock existing article found by urlHash
      mockArticlesWhere.mockReturnValue({
        limit: vi.fn().mockReturnValue({
          get: vi.fn().mockResolvedValue({
            empty: false,
            docs: [
              {
                id: 'existing-article',
                data: () => ({
                  url: 'https://example.com/new-article',
                  canonicalUrl: 'https://example.com/new-article',
                  urlHash: 'somehash',
                  title: 'Existing Article',
                  hostname: 'example.com',
                  status: 'summarized',
                  addedAt: { toDate: () => new Date() },
                }),
              },
            ],
          }),
        }),
      });

      const res = await app.request('/api/articles', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer test-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: 'https://example.com/new-article',
          title: 'New Article',
        }),
      });

      expect(res.status).toBe(201);

      const body = await res.json();
      expect(body.id).toBe('existing-article');
      expect(body.isNew).toBe(false);

      // Should NOT have created new article
      expect(mockArticleDoc.set).not.toHaveBeenCalled();
      // Should have created userArticle
      expect(mockUserArticleDoc.set).toHaveBeenCalled();
    });

    it('should return 400 if URL is missing', async () => {
      const res = await app.request('/api/articles', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer test-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ title: 'No URL' }),
      });

      expect(res.status).toBe(400);
    });

    it('should return 400 if URL is invalid', async () => {
      const res = await app.request('/api/articles', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer test-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ url: 'not-a-valid-url', title: 'Invalid' }),
      });

      expect(res.status).toBe(400);
    });
  });

  describe('DELETE /api/articles/:id', () => {
    it('should delete user article link', async () => {
      // Mock userArticles.where to find the junction record
      mockUserArticlesWhere.mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockReturnValue({
            get: vi.fn().mockResolvedValue({
              empty: false,
              docs: [
                {
                  id: 'ua-1',
                  ref: { delete: vi.fn().mockResolvedValue(undefined) },
                  data: () => ({
                    userId: 'user-123',
                    articleId: 'article-1',
                    status: 'pending',
                  }),
                },
              ],
            }),
          }),
        }),
      });

      const res = await app.request('/api/articles/article-1', {
        method: 'DELETE',
        headers: { Authorization: 'Bearer test-token' },
      });

      expect(res.status).toBe(200);

      const body = await res.json();
      expect(body.success).toBe(true);
    });

    it('should return 404 if article not in user list', async () => {
      // Mock userArticles.where to return empty (not found)
      mockUserArticlesWhere.mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockReturnValue({
            get: vi.fn().mockResolvedValue({
              empty: true,
              docs: [],
            }),
          }),
        }),
      });

      const res = await app.request('/api/articles/nonexistent', {
        method: 'DELETE',
        headers: { Authorization: 'Bearer test-token' },
      });

      expect(res.status).toBe(404);
    });
  });
});
