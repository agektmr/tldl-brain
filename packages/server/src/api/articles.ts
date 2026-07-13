import { Hono } from 'hono';
import { randomUUID } from 'crypto';
import { collections } from '../lib/firestore.js';
import { authMiddleware } from '../lib/auth.js';
import {
  normalizeUrl,
  hashUrl,
} from '@tldl/shared';
import type {
  Article,
  UserArticle,
  SaveArticleRequest,
  SaveArticleResponse,
  PaginatedArticleListResponse,
} from '@tldl/shared';
import type { AppVariables } from '../lib/types.js';

const app = new Hono<{ Variables: AppVariables }>();

const PAGE_SIZE = 50;

// Helper to extract hostname from URL
function extractHostname(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return 'unknown';
  }
}

// GET /api/articles - List user's articles with pagination
app.get('/', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const page = Math.max(1, parseInt(c.req.query('page') || '1', 10));

  // First, get total count of user's articles
  const countSnapshot = await collections.userArticles
    .where('userId', '==', userId)
    .count()
    .get();
  const total = countSnapshot.data().count;

  if (total === 0) {
    const response: PaginatedArticleListResponse = {
      articles: [],
      total: 0,
      page: 1,
      totalPages: 0,
    };
    return c.json(response);
  }

  const totalPages = Math.ceil(total / PAGE_SIZE);
  const offset = (page - 1) * PAGE_SIZE;

  // Query user_articles junction table with pagination
  const userArticlesSnapshot = await collections.userArticles
    .where('userId', '==', userId)
    .orderBy('addedAt', 'desc')
    .offset(offset)
    .limit(PAGE_SIZE)
    .get();

  if (userArticlesSnapshot.empty) {
    const response: PaginatedArticleListResponse = {
      articles: [],
      total,
      page,
      totalPages,
    };
    return c.json(response);
  }

  // Batch fetch articles
  const articleIds = userArticlesSnapshot.docs.map(
    (doc) => doc.data().articleId as string
  );

  // Firestore 'in' queries are limited to 30 items, so we batch
  const articleMap = new Map<string, Article>();
  const batchSize = 30;

  for (let i = 0; i < articleIds.length; i += batchSize) {
    const batch = articleIds.slice(i, i + batchSize);
    const articlesSnapshot = await collections.articles
      .where('__name__', 'in', batch)
      .get();

    for (const doc of articlesSnapshot.docs) {
      const data = doc.data();
      articleMap.set(doc.id, {
        id: doc.id,
        url: data.url as string,
        canonicalUrl: data.canonicalUrl as string,
        urlHash: data.urlHash as string,
        title: data.title as string,
        hostname: data.hostname as string,
        fullText: data.fullText as string | undefined,
        summary: data.summary as string | undefined,
        summaryUrl: data.summaryUrl as string | undefined,
        summaryGcsPath: data.summaryGcsPath as string | undefined,
        status: data.status as Article['status'],
        addedAt: (data.addedAt as FirebaseFirestore.Timestamp).toDate(),
        errorLog: data.errorLog as string | undefined,
        tags: data.tags as string[] | undefined,
        socialDraftJa: data.socialDraftJa as string | undefined,
        socialDraftEn: data.socialDraftEn as string | undefined,
        socialStatus: data.socialStatus as string | undefined,
      });
    }
  }

  // Merge article data with user-specific data
  const articles = userArticlesSnapshot.docs
    .map((doc) => {
      const userArticle = doc.data();
      const article = articleMap.get(userArticle.articleId as string);

      if (!article) {
        return null;
      }

      return {
        id: article.id,
        url: article.url,
        title: article.title,
        hostname: article.hostname,
        status: article.status,
        userStatus: userArticle.status as UserArticle['status'],
        summary: article.summary,
        summaryUrl: article.summaryUrl,
        tags: (userArticle.tags as string[] | undefined) || article.tags,
        socialDraftJa: (article as any).socialDraftJa as string | undefined,
        socialDraftEn: (article as any).socialDraftEn as string | undefined,
        socialStatus: (article as any).socialStatus as string | undefined,
        addedAt: (
          userArticle.addedAt as FirebaseFirestore.Timestamp
        )
          .toDate()
          .toISOString(),
      };
    })
    .filter((a): a is NonNullable<typeof a> => a !== null);

  const response: PaginatedArticleListResponse = {
    articles,
    total,
    page,
    totalPages,
  };
  return c.json(response);
});

// POST /api/articles - Save article (creates or links to existing)
app.post('/', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const body = await c.req.json<SaveArticleRequest>();

  if (!body.url) {
    return c.json({ error: 'URL is required' }, 400);
  }

  // Normalize URL and compute hash for deduplication
  let canonicalUrl: string;
  try {
    canonicalUrl = normalizeUrl(body.url);
  } catch {
    return c.json({ error: 'Invalid URL' }, 400);
  }

  const urlHash = hashUrl(canonicalUrl);
  const hostname = extractHostname(body.url);
  const now = new Date();

  // Check if article already exists by urlHash
  const existingArticleSnapshot = await collections.articles
    .where('urlHash', '==', urlHash)
    .limit(1)
    .get();

  let articleId: string;
  let article: Article;
  let isNew = false;

  if (!existingArticleSnapshot.empty) {
    // Article exists - use existing
    const existingDoc = existingArticleSnapshot.docs[0];
    articleId = existingDoc.id;
    const data = existingDoc.data();
    article = {
      id: articleId,
      url: data.url as string,
      canonicalUrl: data.canonicalUrl as string,
      urlHash: data.urlHash as string,
      title: data.title as string,
      hostname: data.hostname as string,
      status: data.status as Article['status'],
      addedAt: (data.addedAt as FirebaseFirestore.Timestamp).toDate(),
      tags: data.tags as string[] | undefined,
    };

    // Check if user already has this article
    const existingUserArticle = await collections.userArticles
      .where('userId', '==', userId)
      .where('articleId', '==', articleId)
      .limit(1)
      .get();

    if (!existingUserArticle.empty) {
      // User already has this article
      const userArticleData = existingUserArticle.docs[0].data();
      const response: SaveArticleResponse = {
        id: articleId,
        url: article.url,
        title: article.title,
        hostname: article.hostname,
        status: article.status,
        userStatus: userArticleData.status as UserArticle['status'],
        addedAt: (
          userArticleData.addedAt as FirebaseFirestore.Timestamp
        )
          .toDate()
          .toISOString(),
        isNew: false,
      };
      return c.json(response, 200);
    }
  } else {
    // Create new article
    articleId = randomUUID();
    isNew = true;

    // Determine initial status and process content if provided
    let status: Article['status'] = 'pending';
    let fullText: string | undefined;
    let summary: string | undefined;
    let tags: string[] | undefined;

    // If content is provided AND the user has a Gemini key, summarize inline.
    // Otherwise leave status='pending' and let the summarizer job handle it.
    if (body.content && body.content.length > 0) {
      fullText = body.content;
      const user = c.get('user');

      if (user.geminiApiKey) {
        try {
          const { decrypt } = await import('@tldl/shared');
          const { summarizeArticle } = await import('../lib/gemini.js');
          const apiKey = decrypt(user.geminiApiKey);
          const result = await summarizeArticle(apiKey, body.title || 'Untitled', hostname, fullText);
          summary = result.summary;
          tags = result.tags;
          status = 'summarized';
        } catch (error) {
          console.error('Inline summarization failed:', error);
          status = 'pending'; // Let the batch job retry with its own notification handling
        }
      }
    }

    const newArticle: Omit<Article, 'id'> = {
      url: body.url,
      canonicalUrl,
      urlHash,
      title: body.title || 'Untitled',
      hostname,
      status,
      addedAt: now,
      ...(fullText && { fullText }),
      ...(summary && { summary }),
      ...(tags && { tags }),
    };

    await collections.articles.doc(articleId).set(newArticle);

    article = {
      id: articleId,
      ...newArticle,
    };
  }

  // Create user_article junction record
  const userArticleId = randomUUID();
  const userArticle: Omit<UserArticle, 'id'> = {
    userId,
    articleId,
    status: 'pending',
    addedAt: now,
    ...(article.tags && { tags: article.tags }),
  };

  await collections.userArticles.doc(userArticleId).set(userArticle);

  const response: SaveArticleResponse = {
    id: articleId,
    url: article.url,
    title: article.title,
    hostname: article.hostname,
    status: article.status,
    userStatus: 'pending',
    addedAt: now.toISOString(),
    isNew,
  };

  return c.json(response, 201);
});

// POST /api/articles/:id/readd - Re-add article to upcoming podcast
app.post('/:id/readd', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const articleId = c.req.param('id');

  // Verify article exists
  const articleDoc = await collections.articles.doc(articleId).get();
  if (!articleDoc.exists) {
    return c.json({ error: 'Article not found' }, 404);
  }

  // Create a new user_article junction record with pending status
  const userArticleId = randomUUID();
  const now = new Date();
  const articleData = articleDoc.data();
  const articleTags = articleData?.tags as string[] | undefined;
  const userArticle: Omit<UserArticle, 'id'> = {
    userId,
    articleId,
    status: 'pending',
    addedAt: now,
    ...(articleTags && { tags: articleTags }),
  };

  await collections.userArticles.doc(userArticleId).set(userArticle);

  return c.json({ success: true, addedAt: now.toISOString() }, 201);
});

// DELETE /api/articles/:id - Remove article from user's list
app.delete('/:id', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const articleId = c.req.param('id');

  // Find the user_article junction record
  const userArticleSnapshot = await collections.userArticles
    .where('userId', '==', userId)
    .where('articleId', '==', articleId)
    .limit(1)
    .get();

  if (userArticleSnapshot.empty) {
    return c.json({ error: 'Article not found in your list' }, 404);
  }

  // Delete only the junction record, not the article itself
  await userArticleSnapshot.docs[0].ref.delete();

  return c.json({ success: true });
});

// PUT /api/articles/:id/favorite - Toggle favorite status
app.put('/:id/favorite', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const articleId = c.req.param('id');
  const body = await c.req.json<{ isFavorite: boolean }>();

  // Verify user owns this article via junction table
  const userArticleSnapshot = await collections.userArticles
    .where('userId', '==', userId)
    .where('articleId', '==', articleId)
    .limit(1)
    .get();

  if (userArticleSnapshot.empty) {
    return c.json({ error: 'Article not found in your list' }, 404);
  }

  await userArticleSnapshot.docs[0].ref.update({
    isFavorite: !!body.isFavorite,
  });

  return c.json({ success: true, isFavorite: !!body.isFavorite });
});

// PATCH /api/articles/:id - Update article details (e.g., title)
app.patch('/:id', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const articleId = c.req.param('id');
  const body = await c.req.json<{ title?: string }>();

  if (!body.title || body.title.trim().length === 0) {
    return c.json({ error: 'Title is required' }, 400);
  }

  // Verify user owns this article via junction table
  const userArticleSnapshot = await collections.userArticles
    .where('userId', '==', userId)
    .where('articleId', '==', articleId)
    .limit(1)
    .get();

  if (userArticleSnapshot.empty) {
    return c.json({ error: 'Article not found in your list' }, 404);
  }

  // Update the article title
  await collections.articles.doc(articleId).update({
    title: body.title.trim(),
  });

  return c.json({ success: true, title: body.title.trim() });
});

// PATCH /api/articles/:id/social-status - Update social post status (approve/draft/posted)
app.patch('/:id/social-status', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const articleId = c.req.param('id');
  const body = await c.req.json<{ status?: string }>();

  if (!body.status || !['draft', 'approved', 'posted'].includes(body.status)) {
    return c.json({ error: 'Invalid status' }, 400);
  }

  // Verify user owns this article via junction table
  const userArticleSnapshot = await collections.userArticles
    .where('userId', '==', userId)
    .where('articleId', '==', articleId)
    .limit(1)
    .get();

  if (userArticleSnapshot.empty) {
    return c.json({ error: 'Article not found in your list' }, 404);
  }

  await collections.articles.doc(articleId).update({
    socialStatus: body.status,
  });

  return c.json({ success: true, socialStatus: body.status });
});

export { app as articlesRoutes };
