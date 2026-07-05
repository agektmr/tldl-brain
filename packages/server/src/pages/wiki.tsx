/** @jsxImportSource hono/jsx */
import { Hono } from 'hono';
import { authMiddleware } from '../lib/auth.js';
import { collections } from '../lib/firestore.js';
import { renderMarkdownSummary } from '../lib/markdown.js';
import { createStorage, wikiPath } from '@tldl/shared/storage';
import { parseWikiFile, asList } from '@tldl/shared';
import type { WikiPage, WikiPageType } from '@tldl/shared';
import type { AppVariables } from '../lib/types.js';
import { WikiIndexPage, WikiContentPage } from '../view/wiki.js';

const app = new Hono<{ Variables: AppVariables }>();

const PAGE_TYPES: WikiPageType[] = ['entity', 'concept', 'comparison', 'query'];

function isPageType(value: string): value is WikiPageType {
  return (PAGE_TYPES as string[]).includes(value);
}

async function loadIndex(userId: string): Promise<WikiPage[]> {
  const snapshot = await collections.wikiPages
    .where('userId', '==', userId)
    .orderBy('updatedAt', 'desc')
    .get();
  return snapshot.docs.map((doc) => ({ ...(doc.data() as WikiPage), id: doc.id }));
}

/**
 * Resolve [[wikilinks]] to /wiki/:type/:slug anchors (PDD §5.3): match by
 * slug first, then aliases; unresolved links render as plain text with a
 * .broken-link class (the page may be created later).
 */
function resolveWikilinks(body: string, pages: WikiPage[]): string {
  const bySlug = new Map<string, WikiPage>();
  const byAlias = new Map<string, WikiPage>();
  for (const page of pages) {
    if (!bySlug.has(page.slug)) bySlug.set(page.slug, page);
    for (const alias of page.aliases || []) {
      if (!byAlias.has(alias)) byAlias.set(alias, page);
    }
  }
  return body.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, target: string, label?: string) => {
    const key = target.trim().toLowerCase();
    const page = bySlug.get(key) ?? byAlias.get(key);
    const text = (label ?? target).trim();
    if (page) {
      return `[${text}](/wiki/${page.type}/${page.slug})`;
    }
    return `<span class="broken-link">${text}</span>`;
  });
}

// GET /wiki - index page grouped by type, from the current user's wiki_pages
app.get('/', authMiddleware, async (c) => {
  const user = c.get('user');
  const pages = await loadIndex(c.get('userId'));
  return c.html(<WikiIndexPage user={user} pages={pages} />);
});

// GET /wiki/:type/:slug - rendered wiki page (scoped to the current user)
app.get('/:type/:slug', authMiddleware, async (c) => {
  const user = c.get('user');
  const userId = c.get('userId');
  const type = c.req.param('type');
  const slug = c.req.param('slug');

  if (!isPageType(type) || !/^[a-z0-9-]+$/.test(slug)) {
    return c.notFound();
  }

  const storage = createStorage();
  const filePath = wikiPath(userId, type, `${slug}.md`);
  if (!(await storage.fileExists(filePath))) {
    return c.notFound();
  }

  const { frontmatter, body } = parseWikiFile(await storage.readFile(filePath));
  const pages = await loadIndex(userId);
  const html = renderMarkdownSummary(resolveWikilinks(body, pages));

  const title = body.match(/^#\s+(.+)$/m)?.[1]?.trim() || slug;
  const meta = {
    tags: asList(frontmatter.tags),
    sources: asList(frontmatter.sources ?? frontmatter.source),
    updated: typeof frontmatter.updated === 'string' ? frontmatter.updated : undefined,
    confidence: typeof frontmatter.confidence === 'string' ? frontmatter.confidence : undefined,
    contested: frontmatter.contested === true,
  };
  return c.html(<WikiContentPage user={user} title={title} type={type} html={html} meta={meta} />);
});

export { app as wikiRoutes };
