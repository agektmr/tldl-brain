import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { usersRoutes } from './users.js';

// Mock the Gemini verifyApiKey function
vi.mock('../lib/gemini.js', () => ({
  summarizeArticle: vi.fn(),
  verifyApiKey: vi.fn(),
}));

// Set a deterministic ENCRYPTION_KEY for crypto tests
process.env.ENCRYPTION_KEY = 'MDEyMzQ1Njc4OTAxMjM0NTY3ODkwMTIzNDU2Nzg5MDE=';

// Mock Firestore
vi.mock('../lib/firestore.js', () => ({
  collections: {
    users: {
      doc: vi.fn(() => ({
        set: vi.fn().mockResolvedValue(undefined),
        get: vi.fn().mockResolvedValue({
          exists: true,
          data: () => ({
            rssToken: 'test-token',
            podcastConfig: { time: '07:00', timezone: 'UTC', voice: 'Kore' },
            geminiApiKey: undefined,
            geminiKeyValidatedAt: undefined,
          }),
        }),
        update: vi.fn().mockResolvedValue(undefined),
      })),
      where: vi.fn(() => ({
        limit: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({
            empty: false,
            docs: [{
              id: 'user-123',
              data: () => ({
                rssToken: 'test-token',
                podcastConfig: { time: '07:00', timezone: 'UTC', voice: 'Kore' },
              }),
            }],
          }),
        })),
      })),
    },
    sessions: {
      doc: vi.fn(() => ({
        get: vi.fn().mockResolvedValue({ exists: false }),
        set: vi.fn().mockResolvedValue(undefined),
        delete: vi.fn().mockResolvedValue(undefined),
      })),
    },
  },
}));

describe('Users Routes', () => {
  let app: Hono;

  beforeEach(() => {
    app = new Hono();
    app.route('/api/users', usersRoutes);
  });

  describe('POST /api/users', () => {
    it('should create a new user and return userId and rssToken', async () => {
      const res = await app.request('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'new@example.com' }),
      });

      expect(res.status).toBe(201);

      const body = await res.json();
      expect(body).toHaveProperty('userId');
      expect(body).toHaveProperty('rssToken');
      expect(body.userId).toMatch(/^[0-9a-f-]{36}$/); // UUID format
      expect(body.rssToken).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('should sync existing user with correct userId and rssToken', async () => {
      const res = await app.request('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: 'user-123', rssToken: 'test-token' }),
      });

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.userId).toBe('user-123');
      expect(body.rssToken).toBe('test-token');
    });

    it('should fail to sync with incorrect rssToken', async () => {
      const res = await app.request('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: 'user-123', rssToken: 'wrong-token' }),
      });

      expect(res.status).toBe(401);
      const body = await res.json();
      expect(body.error).toBe('Invalid rssToken for existing userId');
    });

    it('should create user with provided IDs if user does not exist', async () => {
      // Import the mock to adjust its behavior
      const { collections } = await import('../lib/firestore.js');
      (collections.users.doc as any).mockReturnValueOnce({
        get: vi.fn().mockResolvedValue({ exists: false }),
        set: vi.fn().mockResolvedValue(undefined),
      });

      const res = await app.request('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: 'new-user', rssToken: 'new-token', email: 'new@example.com' }),
      });

      expect(res.status).toBe(201);
      const body = await res.json();
      expect(body.userId).toBe('new-user');
      expect(body.rssToken).toBe('new-token');
    });
  });

  describe('GET /api/users/config', () => {
    it('should return 401 without auth header', async () => {
      const res = await app.request('/api/users/config', {
        method: 'GET',
      });

      expect(res.status).toBe(401);
    });

    it('should return podcast config with valid token', async () => {
      const res = await app.request('/api/users/config', {
        method: 'GET',
        headers: { 'Authorization': 'Bearer test-token' },
      });

      expect(res.status).toBe(200);

      const body = await res.json();
      expect(body).toHaveProperty('podcastConfig');
      expect(body.podcastConfig).toEqual({
        time: '07:00',
        timezone: 'UTC',
        voice: 'Kore',
      });
    });
  });

  describe('PUT /api/users/config', () => {
    it('should update podcast settings', async () => {
      const res = await app.request('/api/users/config', {
        method: 'PUT',
        headers: {
          'Authorization': 'Bearer test-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ time: '08:00', voice: 'Charon' }),
      });

      expect(res.status).toBe(200);

      const body = await res.json();
      expect(body).toHaveProperty('podcastConfig');
    });
  });
});

describe('GET /api/users/config (gemini fields)', () => {
  let app: Hono;

  beforeEach(() => {
    app = new Hono();
    app.route('/api/users', usersRoutes);
  });

  it('exposes hasGeminiApiKey=false when no key is set', async () => {
    const res = await app.request('/api/users/config', {
      method: 'GET',
      headers: { Authorization: 'Bearer test-token' },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.hasGeminiApiKey).toBe(false);
    expect(body.geminiKeyValidatedAt).toBeUndefined();
  });
});

describe('PUT /api/users/config (gemini key)', () => {
  let app: Hono;

  beforeEach(() => {
    app = new Hono();
    app.route('/api/users', usersRoutes);
  });

  it('stores an encrypted blob when verifyApiKey succeeds', async () => {
    const { verifyApiKey } = await import('../lib/gemini.js');
    (verifyApiKey as any).mockResolvedValueOnce(undefined);

    const { collections } = await import('../lib/firestore.js');
    const updateSpy = vi.fn().mockResolvedValue(undefined);
    (collections.users.doc as any).mockReturnValueOnce({
      update: updateSpy,
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({
          rssToken: 'test-token',
          podcastConfig: { time: '07:00', timezone: 'UTC', voice: 'Kore' },
        }),
      }),
    });

    const res = await app.request('/api/users/config', {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer test-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ geminiApiKey: 'AIza-test-key' }),
    });
    expect(res.status).toBe(200);
    expect(verifyApiKey).toHaveBeenCalledWith('AIza-test-key');
    expect(updateSpy).toHaveBeenCalled();
    const update = updateSpy.mock.calls[0][0];
    expect(update).toHaveProperty('geminiApiKey');
    expect(update.geminiApiKey).toMatchObject({ v: 1 });
    expect(update).toHaveProperty('geminiKeyValidatedAt');
  });

  it('returns 400 and does not store when verifyApiKey throws', async () => {
    const { verifyApiKey } = await import('../lib/gemini.js');
    (verifyApiKey as any).mockRejectedValueOnce(new Error('API key not valid'));

    const { collections } = await import('../lib/firestore.js');
    const updateSpy = vi.fn().mockResolvedValue(undefined);
    (collections.users.doc as any).mockReturnValueOnce({
      update: updateSpy,
      get: vi.fn().mockResolvedValue({ exists: true, data: () => ({}) }),
    });

    const res = await app.request('/api/users/config', {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer test-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ geminiApiKey: 'bad-key' }),
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('invalid_api_key');
    // Must return canonical message — must NOT leak the upstream error text
    expect(body.message).toContain('Please check the key and try again');
    expect(body.message).not.toContain('API key not valid');
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it('returns 400 when geminiApiKey is null (type guard)', async () => {
    const { verifyApiKey } = await import('../lib/gemini.js');
    vi.clearAllMocks();

    const { collections } = await import('../lib/firestore.js');
    const updateSpy = vi.fn().mockResolvedValue(undefined);
    (collections.users.doc as any).mockReturnValueOnce({
      update: updateSpy,
      get: vi.fn().mockResolvedValue({ exists: true, data: () => ({}) }),
    });

    const res = await app.request('/api/users/config', {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer test-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ geminiApiKey: null }),
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('invalid_api_key');
    expect(updateSpy).not.toHaveBeenCalled();
    expect(verifyApiKey).not.toHaveBeenCalled();
  });
});
