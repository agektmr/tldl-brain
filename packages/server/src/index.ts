// Load .env from monorepo root (must be first import)
import './env.js';

import { validateEncryptionKey } from '@tldl/shared';

try {
  validateEncryptionKey();
} catch (err) {
  console.error('FATAL: ENCRYPTION_KEY missing or invalid:', err instanceof Error ? err.message : err);
  process.exit(1);
}

import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { usersRoutes } from './api/users.js';
import { articlesRoutes } from './api/articles.js';
import { authRoutes } from './api/auth.js';
import { configRoutes } from './api/config.js';
import { feedRoutes } from './api/feed.js';
import { rssRoutes } from './api/rss.js';
import { episodesApiRoutes } from './api/episodes.js';
import { passkeyRoutes } from './api/passkey.js';
import { webhookRoutes } from './api/webhooks.js';
import { notificationsRoutes } from './api/notifications.js';
import { jobsRoutes } from './api/jobs.js';
import { sourcesRoutes } from './api/sources.js';
import { audioRoutes } from './api/audio.js';
import { wikiRoutes } from './pages/wiki.js';
import { loginRoutes } from './pages/login.js';
import { signupRoutes } from './pages/signup.js';
import { dashboardRoutes } from './pages/dashboard.js';
import { transcriptRoutes } from './pages/transcript.js';
import { addRoutes } from './pages/add.js';
import { articlesPageRoutes } from './pages/articles-page.js';
import { episodesPageRoutes } from './pages/episodes-page.js';
import type { AppVariables } from './lib/types.js';

const app = new Hono<{ Variables: AppVariables }>();

// Middleware
app.use('*', logger());
app.use('*', cors({
  origin: '*', // For extension access; tighten in production
  allowMethods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowHeaders: ['Content-Type', 'Authorization'],
}));

// PWA manifest
app.get('/manifest.json', (c) => {
  const manifest = {
    name: 'TLDL',
    short_name: 'TLDL',
    description: 'Save articles for your daily podcast',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#0f0f0f',
    theme_color: '#6366f1',
    icons: [
      {
        src: '/icon-192.svg',
        sizes: '192x192',
        type: 'image/svg+xml',
      },
      {
        src: '/icon-512.svg',
        sizes: '512x512',
        type: 'image/svg+xml',
      },
      {
        src: '/icon-maskable.svg',
        sizes: '512x512',
        type: 'image/svg+xml',
        purpose: 'maskable',
      },
    ],
    share_target: {
      action: '/add',
      method: 'GET',
      params: {
        title: 'title',
        text: 'text',
        url: 'url',
      },
    },
  };

  c.header('Content-Type', 'application/manifest+json');
  return c.json(manifest);
});

// Serve static files from public folder (icons, sw.js, etc.)
app.use('/*', serveStatic({ root: './public' }));

// Health check
app.get('/health', (c) => c.json({ status: 'healthy' }));

// API routes
app.route('/api/users', usersRoutes);
app.route('/api/articles', articlesRoutes);
app.route('/api/auth/passkey', passkeyRoutes);
app.route('/api/auth', authRoutes);
app.route('/api/config', configRoutes);
app.route('/api/rss', rssRoutes);
app.route('/api/episodes', episodesApiRoutes);
app.route('/api/webhooks', webhookRoutes);
app.route('/api/notifications', notificationsRoutes);
app.route('/api/jobs', jobsRoutes);
app.route('/api/sources', sourcesRoutes);

// Public routes (no auth)
app.route('/', loginRoutes);
app.route('/signup', signupRoutes);

// Page routes (session-based)
app.route('/feed', feedRoutes);
app.route('/audio', audioRoutes);
app.route('/wiki', wikiRoutes);
app.route('/dashboard', dashboardRoutes);
app.route('/transcript', transcriptRoutes);
app.route('/add', addRoutes);
app.route('/articles', articlesPageRoutes);
app.route('/episodes', episodesPageRoutes);

// Start server
const port = parseInt(process.env.PORT || '8080', 10);

console.log(`🚀 TLDL API starting on port ${port}`);

serve({
  fetch: app.fetch,
  port,
});

export default app;
