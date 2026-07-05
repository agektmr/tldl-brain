/** @jsxImportSource hono/jsx */
import { Hono } from 'hono';
import { FieldValue } from '@google-cloud/firestore';
import { authMiddleware } from '../lib/auth.js';
import { collections } from '../lib/firestore.js';
import { WEBHOOK_PROVIDERS } from '../lib/webhook-providers/index.js';
import type { Article, UserArticle, RssFeed, RssFeedEntry } from '@tldl/shared';
import type { AppVariables } from '../lib/types.js';
import { DashboardPage } from '../view/dashboard.js';
import type { DisplayArticle } from '../view/components/article-row.js';
import type { DisplayEpisode } from '../view/components/episode-row.js';

const app = new Hono<{ Variables: AppVariables }>();

// Helper function to fetch dashboard data
async function fetchDashboardData(userId: string) {
  // Fetch user's articles from the past 3 days via junction table
  const threeDaysAgo = new Date();
  threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);

  const userArticlesSnapshot = await collections.userArticles
    .where('userId', '==', userId)
    .where('addedAt', '>=', threeDaysAgo)
    .orderBy('addedAt', 'desc')
    .limit(50)
    .get();

  let articles: DisplayArticle[] = [];

  if (!userArticlesSnapshot.empty) {
    // Batch fetch articles
    const articleIds = userArticlesSnapshot.docs.map(
      (doc) => doc.data().articleId as string
    );

    const articleMap = new Map<string, Article & { socialDraftJa?: string; socialDraftEn?: string; socialStatus?: string }>();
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
    articles = userArticlesSnapshot.docs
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
  }

  // Fetch favorite articles
  const favArticlesSnapshot = await collections.userArticles
    .where('userId', '==', userId)
    .where('isFavorite', '==', true)
    .orderBy('addedAt', 'desc')
    .limit(10)
    .get();

  let favoriteArticles: DisplayArticle[] = [];

  if (!favArticlesSnapshot.empty) {
    const favArticleIds = favArticlesSnapshot.docs.map(
      (doc) => doc.data().articleId as string
    );

    const favArticleMap = new Map<string, Article & { socialDraftJa?: string; socialDraftEn?: string; socialStatus?: string }>();
    for (let i = 0; i < favArticleIds.length; i += 30) {
      const batch = favArticleIds.slice(i, i + 30);
      const snapshot = await collections.articles
        .where('__name__', 'in', batch)
        .get();

      for (const doc of snapshot.docs) {
        const data = doc.data();
        favArticleMap.set(doc.id, {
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

    favoriteArticles = favArticlesSnapshot.docs
      .map((doc) => {
        const ua = doc.data();
        const article = favArticleMap.get(ua.articleId as string);
        if (!article) return null;
        return {
          ...article,
          tags: (ua.tags as string[] | undefined) || article.tags,
          userStatus: ua.status as UserArticle['status'],
          userAddedAt: (ua.addedAt as FirebaseFirestore.Timestamp).toDate(),
          isFavorite: true,
        };
      })
      .filter((a): a is NonNullable<typeof a> => a !== null);
  }

  // Fetch recent digests
  const digestsSnapshot = await collections.dailyDigests
    .where('userId', '==', userId)
    .orderBy('createdAt', 'desc')
    .limit(10)
    .get();

  const digests = digestsSnapshot.docs.map(doc => {
    const data = doc.data();
    return {
      id: doc.id,
      ...data,
      isFavorite: (data.isFavorite as boolean | undefined) || false,
    };
  }) as DisplayEpisode[];

  // Fetch favorite episodes
  const favEpisodesSnapshot = await collections.dailyDigests
    .where('userId', '==', userId)
    .where('isFavorite', '==', true)
    .orderBy('createdAt', 'desc')
    .limit(10)
    .get();

  const favoriteEpisodes = favEpisodesSnapshot.docs.map(doc => {
    const data = doc.data();
    return {
      id: doc.id,
      ...data,
      isFavorite: true,
    };
  }) as DisplayEpisode[];

  // Fetch user's RSS feed subscriptions
  const subsSnapshot = await collections.userRssFeeds
    .where('userId', '==', userId)
    .get();

  let rssFeeds: RssFeed[] = [];
  let rssFeedEntries: (RssFeedEntry & { isNew: boolean })[] = [];

  if (!subsSnapshot.empty) {
    const feedIds = subsSnapshot.docs.map((doc) => doc.data().feedId as string);

    // Fetch feed details
    const feedMap = new Map<string, RssFeed>();
    for (let i = 0; i < feedIds.length; i += 30) {
      const batch = feedIds.slice(i, i + 30);
      const feedsSnapshot = await collections.rssFeeds
        .where('__name__', 'in', batch)
        .get();
      for (const doc of feedsSnapshot.docs) {
        const data = doc.data();
        feedMap.set(doc.id, {
          id: doc.id,
          url: data.url as string,
          title: data.title as string | undefined,
          lastFetchedAt: data.lastFetchedAt
            ? (data.lastFetchedAt as FirebaseFirestore.Timestamp).toDate()
            : undefined,
          lastError: data.lastError as string | undefined,
          addedAt: (data.addedAt as FirebaseFirestore.Timestamp).toDate(),
        });
      }
    }
    rssFeeds = feedIds
      .map((id) => feedMap.get(id))
      .filter((f): f is RssFeed => f !== undefined);

    // Fetch feed entries (most recent 100)
    const newThreshold = new Date();
    newThreshold.setHours(newThreshold.getHours() - 6);

    for (let i = 0; i < feedIds.length; i += 30) {
      const batch = feedIds.slice(i, i + 30);
      const entriesSnapshot = await collections.rssFeedEntries
        .where('feedId', 'in', batch)
        .orderBy('publishedAt', 'desc')
        .limit(100)
        .get();

      for (const doc of entriesSnapshot.docs) {
        const data = doc.data();
        const publishedAt = data.publishedAt
          ? (data.publishedAt as FirebaseFirestore.Timestamp).toDate()
          : new Date();

        rssFeedEntries.push({
          id: doc.id,
          feedId: data.feedId as string,
          title: data.title as string,
          url: data.url as string,
          urlHash: data.urlHash as string,
          publishedAt,
          author: data.author as string | undefined,
          summary: data.summary as string | undefined,
          feedTitle: data.feedTitle as string | undefined,
          isNew: publishedAt > newThreshold,
        });
      }
    }

    // Sort by publishedAt descending
    rssFeedEntries.sort(
      (a, b) => b.publishedAt.getTime() - a.publishedAt.getTime()
    );
  }

  return { articles, digests, rssFeeds, rssFeedEntries, favoriteArticles, favoriteEpisodes };
}

// GET /dashboard - Session-based dashboard (no token in URL)
app.get('/', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const user = c.get('user');

  const { articles, digests, rssFeeds, rssFeedEntries, favoriteArticles, favoriteEpisodes } = await fetchDashboardData(userId);

  // Check if running locally, otherwise use Host header or APP_BASE_URL
  const host = c.req.header('Host') || '';
  const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1');
  let baseUrl: string;
  if (isLocal) {
    const protocol = c.req.header('X-Forwarded-Proto') || 'http';
    baseUrl = `${protocol}://${host}`;
  } else {
    // Prefer the actual Host header in production, fallback to APP_BASE_URL
    baseUrl = host ? `https://${host}` : (process.env.APP_BASE_URL || '');
  }
  const webhookProviderMeta = Object.values(WEBHOOK_PROVIDERS).map((p) => ({
    key: p.key,
    name: p.name,
    fields: p.fields,
  }));

  return c.html(
    <DashboardPage
      user={user}
      articles={articles}
      digests={digests}
      rssFeeds={rssFeeds}
      rssFeedEntries={rssFeedEntries}
      baseUrl={baseUrl}
      favoriteArticles={favoriteArticles}
      favoriteEpisodes={favoriteEpisodes}
      webhookProviderMeta={webhookProviderMeta}
    />
  );
});

// POST /dashboard/settings - Session-based settings save
app.post('/settings', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const body = await c.req.json<{
    time?: number;
    voice?: string;
    language?: string;
  }>();

  const updates: Record<string, unknown> = {
    'podcastConfig.time': typeof body.time === 'number' ? body.time : 7,
    'podcastConfig.voice': body.voice || 'Kore',
  };
  if (body.language === 'en' || body.language === 'ja') {
    updates['podcastConfig.language'] = body.language;
  }

  await collections.users.doc(userId).update(updates);

  return c.json({ success: true });
});

// POST /dashboard/webhook-providers/:provider - Upsert webhook provider config
app.post('/webhook-providers/:provider', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const provider = c.req.param('provider');
  const meta = WEBHOOK_PROVIDERS[provider];
  if (!meta) {
    return c.json({ error: 'Unknown provider' }, 400);
  }

  const body = await c.req.json<{
    webhookSecret?: string;
    config?: Record<string, string>;
  }>();

  const updates: Record<string, unknown> = {};
  const secret = body.webhookSecret?.trim();
  if (secret) {
    updates[`webhookProviders.${provider}.webhookSecret`] = secret;
  }
  if (body.config) {
    for (const field of meta.fields) {
      const value = body.config[field.key]?.trim();
      if (value) {
        updates[`webhookProviders.${provider}.config.${field.key}`] = value;
      }
    }
  }

  // Ensure the provider slot exists even if user hit "Add" without filling fields.
  const userDoc = await collections.users.doc(userId).get();
  const existing = (userDoc.data()?.webhookProviders as Record<string, unknown> | undefined)?.[provider];
  if (!existing && Object.keys(updates).length === 0) {
    updates[`webhookProviders.${provider}`] = { webhookSecret: '', config: {} };
  }

  if (Object.keys(updates).length > 0) {
    await collections.users.doc(userId).update(updates);
  }

  return c.json({ success: true });
});

// DELETE /dashboard/webhook-providers/:provider - Remove webhook provider config
app.delete('/webhook-providers/:provider', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const provider = c.req.param('provider');

  await collections.users.doc(userId).update({
    [`webhookProviders.${provider}`]: FieldValue.delete(),
  });

  return c.json({ success: true });
});

export { app as dashboardRoutes };
