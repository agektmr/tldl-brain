import { Hono } from 'hono';
import { randomUUID } from 'crypto';
import { authMiddleware } from '../lib/auth.js';
import { collections } from '../lib/firestore.js';
import { normalizeUrl, hashUrl } from '@tldl/shared';
import { processSync } from '../lib/sync-processor.js';
import type { Source } from '@tldl/shared';
import type { AppVariables } from '../lib/types.js';
import { AddPage } from '../view/add.js';

const app = new Hono<{ Variables: AppVariables }>();

// Helper to extract hostname from URL
function extractHostname(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return 'unknown';
  }
}

// Helper to extract URL from text (Android often puts URL in text field)
function extractUrlFromText(text: string): string | null {
  const urlRegex = /https?:\/\/[^\s]+/i;
  const match = text.match(urlRegex);
  return match ? match[0] : null;
}

// Helper to fetch page title from URL
async function fetchPageTitle(url: string): Promise<string> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000); // 5 second timeout

    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; TLDL/1.0)',
        'Accept': 'text/html',
      },
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      return 'Untitled';
    }

    const html = await response.text();

    // Extract title from HTML
    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    if (titleMatch && titleMatch[1]) {
      // Clean up the title (trim, decode entities, limit length)
      let title = titleMatch[1]
        .trim()
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&nbsp;/g, ' ');

      // Limit to 200 characters
      if (title.length > 200) {
        title = title.substring(0, 197) + '...';
      }

      return title || 'Untitled';
    }

    return 'Untitled';
  } catch {
    // Network error, timeout, or parsing error
    return 'Untitled';
  }
}

// GET /add - Mobile-friendly add URL page (session-based)
app.get('/', authMiddleware, async (c) => {
  // Handle GET share targets (title, text, url as query params)
  let prefillUrl = c.req.query('url') || '';

  // If no URL, try to extract from text (Android workaround)
  if (!prefillUrl) {
    const text = c.req.query('text') || '';
    const extractedUrl = extractUrlFromText(text);
    if (extractedUrl) {
      prefillUrl = extractedUrl;
    }
  }

  // If still no URL, try title (some apps put URL there)
  if (!prefillUrl) {
    const title = c.req.query('title') || '';
    const extractedUrl = extractUrlFromText(title);
    if (extractedUrl) {
      prefillUrl = extractedUrl;
    }
  }

  const success = c.req.query('success') === 'true';
  const error = c.req.query('error');

  const user = c.get('user');
  return c.html(<AddPage user={user} prefillUrl={prefillUrl} success={success} error={error} />);
});

// POST /add - Handle form submission and Web Share Target (session-based)
app.post('/', authMiddleware, async (c) => {
  const userId = c.get('userId');
  let url: string | null = null;
  let title: string | null = null;
  let text: string | null = null;
  let body: any = null;
  const contentType = c.req.header('Content-Type') || '';
  const acceptHeader = c.req.header('Accept') || '';
  const wantsJson = acceptHeader.includes('application/json') || contentType.includes('application/json');

  if (contentType.includes('multipart/form-data')) {
    // Web Share Target POST
    const formData = await c.req.parseBody();
    url = (formData['url'] as string) || null;
    title = (formData['title'] as string) || null;
    text = (formData['text'] as string) || null;
  } else if (contentType.includes('application/x-www-form-urlencoded')) {
    // Regular form submission
    const formData = await c.req.parseBody();
    url = (formData['url'] as string) || null;
  } else if (contentType.includes('application/json')) {
    body = await c.req.json();
    url = body.url || null;
  }

  // If no URL, try to extract from text or title (Android workaround)
  if (!url && text) {
    url = extractUrlFromText(text);
  }
  if (!url && title) {
    url = extractUrlFromText(title);
  }

  if (!url) {
    if (wantsJson) {
      return c.json({ success: false, error: 'URL is required' }, 400);
    }
    return c.redirect('/add?error=URL+is+required');
  }

  // Normalize URL and compute hash for deduplication
  let canonicalUrl: string;
  try {
    canonicalUrl = normalizeUrl(url);
  } catch {
    if (wantsJson) {
      return c.json({ success: false, error: 'Invalid URL' }, 400);
    }
    return c.redirect('/add?error=Invalid+URL');
  }

  const urlHash = hashUrl(canonicalUrl);
  const now = new Date();
  const hostname = extractHostname(url);

  // Brain intake (PRD 3.1): /add is the only entry point into /sources.
  // Dedup per user by urlHash; a previously failed source is re-queued.
  const existingSnapshot = await collections.sources
    .where('userId', '==', userId)
    .where('urlHash', '==', urlHash)
    .limit(1)
    .get();

  if (!existingSnapshot.empty) {
    const existingDoc = existingSnapshot.docs[0];
    if (existingDoc.data().status === 'failed') {
      await existingDoc.ref.update({ status: 'queued', errorLog: '', queuedAt: now });
      await collections.articles.doc(existingDoc.id).set({ status: 'pending' }, { merge: true });
      if (wantsJson) {
        return c.json({ success: true, message: 'Article re-queued' });
      }
      return c.redirect('/add?success=true');
    }
    if (wantsJson) {
      return c.json({ success: true, message: 'Article already saved' });
    }
    return c.redirect('/add?success=true');
  }

  // Use provided title, or fetch from page if not specified
  const sourceTitle = title || (await fetchPageTitle(url));
  const sourceId = randomUUID();

  const source: Omit<Source, 'id'> = {
    userId,
    url,
    canonicalUrl,
    urlHash,
    title: sourceTitle,
    hostname,
    status: 'queued',
    queuedAt: now,
  };
  await collections.sources.doc(sourceId).set(source);

  // Instant dashboard visibility
  await collections.articles.doc(sourceId).set({
    url,
    canonicalUrl,
    urlHash,
    title: sourceTitle,
    hostname,
    status: 'pending',
    addedAt: now,
  }, { merge: true });
  await collections.userArticles.doc().set({
    userId,
    articleId: sourceId,
    status: 'pending',
    addedAt: now,
    isFavorite: false,
  });

  const isSync = c.req.query('sync') === 'true' || (wantsJson && body?.sync === true);

  if (isSync) {
    const syncResult = await processSync({ id: sourceId, ...source } as Source);
    return c.json(syncResult, syncResult.success ? 200 : 500);
  }

  // Fire-and-forget background processSync so Web UI submissions always
  // create local wiki files (same pipeline as Discord sync=true).
  processSync({ id: sourceId, ...source } as Source).catch(err => {
    console.error('Background processSync failed:', err instanceof Error ? err.message : err);
  });

  if (wantsJson) {
    return c.json({ success: true, message: 'Article added successfully' });
  }
  return c.redirect('/add?success=true');
});

export { app as addRoutes };
