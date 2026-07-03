/**
 * Brain CLI E2E tests — spawns cli.mjs against a local mock HTTP server.
 * No real Firestore or server needed.
 */
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const CLI = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));

// ─── Mock server ──────────────────────────────────────────────────────────────

const MOCK_SESSION_TOKEN = 'test-session-token-abc123';
const MOCK_RSS_TOKEN = 'test-rss-token-xyz789';

/** Routes: map of "METHOD /path" → handler(req) → { status, body } */
const routes = {
  'POST /api/auth/login': async (req) => {
    const body = await readBody(req);
    if (body.email === 'test@example.com' && body.rssToken === MOCK_RSS_TOKEN) {
      return { status: 200, body: { sessionToken: MOCK_SESSION_TOKEN } };
    }
    return { status: 401, body: { error: 'Invalid credentials' } };
  },

  'POST /add': async (req) => {
    const body = await readBody(req);
    if (!body.url) return { status: 400, body: { error: 'url required' } };
    return { status: 200, body: { message: 'Article already saved' } };
  },

  'POST /add?sync=true': async (req) => {
    const body = await readBody(req);
    if (!body.url) return { status: 400, body: { error: 'url required' } };
    return {
      status: 200,
      body: {
        success: true,
        rawPath: 'raw/articles/test-article.md',
        concepts: ['TypeScript', 'Testing'],
        entities: ['Vitest'],
      },
    };
  },

  'GET /api/jobs/status': async () => ({
    status: 200,
    body: { active: null, queued: [] },
  }),

  'GET /api/sources?limit=1': async () => ({
    status: 200,
    body: { sources: [{ status: 'queued', url: 'https://example.com', title: 'Example' }] },
  }),

  'GET /api/sources?limit=200': async () => ({
    status: 200,
    body: {
      sources: [
        { status: 'processed', url: 'https://example.com/a', title: 'Article A' },
        { status: 'failed', url: 'https://example.com/b', title: 'Article B', errorLog: 'timeout' },
        { status: 'queued', url: 'https://example.com/c', title: 'Article C' },
      ],
    },
  }),

  'GET /api/sources?limit=50': async () => ({
    status: 200,
    body: {
      sources: [
        { status: 'processed', url: 'https://example.com/a', title: 'Article A' },
        { status: 'failed', url: 'https://example.com/b', title: 'Article B', errorLog: 'timeout' },
        { status: 'queued', url: 'https://example.com/c', title: 'Article C' },
      ],
    },
  }),

  'GET /api/sources?status=failed&limit=50': async () => ({
    status: 200,
    body: {
      sources: [
        { status: 'failed', url: 'https://example.com/b', title: 'Article B', errorLog: 'timeout' },
      ],
    },
  }),

  'POST /api/jobs/run': async (req) => {
    const body = await readBody(req);
    return {
      status: 202,
      body: { run: { id: 'run-001', status: 'running', cloudRunExecution: 'exec-001' } },
    };
  },
};

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => { data += chunk; });
    req.on('end', () => {
      try { resolve(JSON.parse(data)); } catch { resolve({}); }
    });
  });
}

let server;
let BASE_URL;

beforeAll(async () => {
  server = createServer(async (req, res) => {
    const key = `${req.method} ${req.url}`;
    const handler = routes[key];
    if (!handler) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: `No mock for ${key}` }));
      return;
    }
    const { status, body } = await handler(req);
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  BASE_URL = `http://127.0.0.1:${port}`;
});

afterAll(() => {
  server?.close();
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

function runCLI(args, extraEnv = {}) {
  return new Promise((resolve) => {
    const env = {
      ...process.env,
      TLDL_API_URL: BASE_URL,
      TLDL_API_TOKEN: MOCK_SESSION_TOKEN,
      HOME: '/tmp/brain-cli-test', // isolate from real ~/.tldl/config.json
      ...extraEnv,
    };

    const child = spawn('node', [CLI, ...args], { env });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('brain login', () => {
  it('succeeds with valid credentials', async () => {
    const { code, stdout } = await runCLI(
      ['login', 'test@example.com', MOCK_RSS_TOKEN],
      { TLDL_API_TOKEN: '' },
    );
    expect(code).toBe(0);
    expect(stdout).toContain('Logged in as test@example.com');
  });

  it('fails with wrong rssToken', async () => {
    const { code, stderr, stdout } = await runCLI(
      ['login', 'test@example.com', 'wrong-token'],
      { TLDL_API_TOKEN: '' },
    );
    expect(code).toBe(1);
    expect(stderr + stdout).toMatch(/Login failed|Invalid credentials/);
  });
});

describe('brain add', () => {
  it('sync add prints success with rawPath and concepts', async () => {
    const { code, stdout } = await runCLI(['add', 'https://example.com/article']);
    expect(code).toBe(0);
    expect(stdout).toContain('Sync complete');
    expect(stdout).toContain('raw/articles/test-article.md');
    expect(stdout).toContain('TypeScript');
  });

  it('--queue add prints queued confirmation', async () => {
    const { code, stdout } = await runCLI(['add', 'https://example.com/article', '--queue']);
    expect(code).toBe(0);
    expect(stdout).toContain('Queued successfully');
  });

  it('missing URL exits with code 1', async () => {
    const { code, stderr } = await runCLI(['add']);
    expect(code).toBe(1);
    expect(stderr).toContain('URL is required');
  });
});

describe('brain status', () => {
  it('prints TLDL Brain Status header and source counts', async () => {
    const { code, stdout } = await runCLI(['status']);
    expect(code).toBe(0);
    expect(stdout).toContain('TLDL Brain Status');
    expect(stdout).toMatch(/processed=1/);
    expect(stdout).toMatch(/failed=1/);
    expect(stdout).toMatch(/queued=1/);
  });

  it('shows none for active when no job is running', async () => {
    const { code, stdout } = await runCLI(['status']);
    expect(code).toBe(0);
    expect(stdout).toContain('Active:   none');
  });
});

describe('brain sources', () => {
  it('lists sources with status tags', async () => {
    const { code, stdout } = await runCLI(['sources']);
    expect(code).toBe(0);
    expect(stdout).toContain('Sources');
    expect(stdout).toContain('processed');
    expect(stdout).toContain('Article A');
    expect(stdout).toContain('Article B');
  });

  it('shows warning icon for sources with errors', async () => {
    const { code, stdout } = await runCLI(['sources']);
    expect(code).toBe(0);
    expect(stdout).toContain('⚠️');
  });

  it('--status filter passes through to API', async () => {
    const { code, stdout } = await runCLI(['sources', '--status', 'failed']);
    expect(code).toBe(0);
    expect(stdout).toContain('Article B');
    expect(stdout).not.toContain('Article A');
  });
});

describe('brain run', () => {
  it('triggers summarizer job and prints execution id', async () => {
    const { code, stdout } = await runCLI(['run', 'summarizer']);
    expect(code).toBe(0);
    expect(stdout).toContain('Job triggered: summarizer');
    expect(stdout).toContain('run-001');
  });

  it('rejects unknown job type', async () => {
    const { code, stderr } = await runCLI(['run', 'unknown']);
    expect(code).toBe(1);
    expect(stderr).toContain('type must be');
  });
});

describe('error handling', () => {
  it('missing TLDL_API_TOKEN exits with code 1', async () => {
    // Use a fresh HOME with no .tldl/config.json so the fallback path is empty too
    const { code, stderr } = await runCLI(['sources'], {
      TLDL_API_TOKEN: '',
      HOME: `/tmp/brain-cli-test-empty-${Date.now()}`,
    });
    expect(code).toBe(1);
    expect(stderr).toContain('TLDL_API_TOKEN is not set');
  });

  it('unknown command exits with code 1', async () => {
    const { code, stderr } = await runCLI(['bogus']);
    expect(code).toBe(1);
    expect(stderr).toContain('Unknown command');
  });
});
