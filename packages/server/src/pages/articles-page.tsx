import { Hono } from 'hono';
import { authMiddleware } from '../lib/auth.js';
import { collections } from '../lib/firestore.js';
import type { Article, UserArticle } from '@tldl/shared';
import type { AppVariables } from '../lib/types.js';
import { ArticlesPage } from '../view/articles-page.js';
import type { DisplayArticle } from '../view/articles-page.js';

const app = new Hono<{ Variables: AppVariables }>();

const PAGE_SIZE = 50;

// Helper function to fetch paginated articles
async function fetchArticles(userId: string, page: number, favoritesOnly = false, tag?: string) {
  // Get total count
  let countQuery = collections.userArticles
    .where('userId', '==', userId) as FirebaseFirestore.Query;
  if (favoritesOnly) {
    countQuery = countQuery.where('isFavorite', '==', true);
  }
  if (tag) {
    countQuery = countQuery.where('tags', 'array-contains', tag);
  }
  const countSnapshot = await countQuery.count().get();
  const total = countSnapshot.data().count;

  if (total === 0) {
    return { articles: [], total: 0, page: 1, totalPages: 0 };
  }

  const totalPages = Math.ceil(total / PAGE_SIZE);
  const offset = (page - 1) * PAGE_SIZE;

  // Fetch user articles with pagination
  let query = collections.userArticles
    .where('userId', '==', userId) as FirebaseFirestore.Query;
  if (favoritesOnly) {
    query = query.where('isFavorite', '==', true);
  }
  if (tag) {
    query = query.where('tags', 'array-contains', tag);
  }
  const userArticlesSnapshot = await query
    .orderBy('addedAt', 'desc')
    .offset(offset)
    .limit(PAGE_SIZE)
    .get();

  if (userArticlesSnapshot.empty) {
    return { articles: [], total, page, totalPages };
  }

  // Batch fetch articles
  const articleIds = userArticlesSnapshot.docs.map(
    (doc) => doc.data().articleId as string
  );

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
  const articles: DisplayArticle[] = userArticlesSnapshot.docs
    .map((doc) => {
      const userArticle = doc.data();
      const article = articleMap.get(userArticle.articleId as string);

      if (!article) {
        return null;
      }

      return {
        ...article,
        tags: (userArticle.tags as string[] | undefined) || article.tags,
        userStatus: userArticle.status as UserArticle['status'],
        userAddedAt: (
          userArticle.addedAt as FirebaseFirestore.Timestamp
        ).toDate(),
        isFavorite: (userArticle.isFavorite as boolean | undefined) || false,
      };
    })
    .filter((a): a is NonNullable<typeof a> => a !== null);

  return { articles, total, page, totalPages };
}

// GET /articles - HTML page with all articles
app.get('/', authMiddleware, async (c) => {
  const user = c.get('user');
  const userId = c.get('userId');
  const page = Math.max(1, parseInt(c.req.query('page') || '1', 10));
  const favoritesOnly = c.req.query('favorites') === 'true';
  const tag = c.req.query('tag') || undefined;

  const { articles, total, totalPages } = await fetchArticles(userId, page, favoritesOnly, tag);

  return c.html(
    <ArticlesPage
      user={user}
      articles={articles}
      currentPage={page}
      totalPages={totalPages}
      total={total}
      favoritesOnly={favoritesOnly}
      tag={tag}
    />
  );
});

export { app as articlesPageRoutes };
