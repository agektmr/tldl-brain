import { Hono } from 'hono';
import { randomUUID } from 'crypto';
import { authMiddleware } from '../lib/auth.js';
import { collections } from '../lib/firestore.js';
import {
  normalizeUrl,
  hashUrl,
  fetchAndParseFeed,
} from '@tldl/shared';
import type {
  RssFeed,
  RssFeedEntry,
  UserRssFeed,
  Article,
  UserArticle,
} from '@tldl/shared';
import type { AppVariables } from '../lib/types.js';

const app = new Hono<{ Variables: AppVariables }>();

const ENTRIES_PAGE_SIZE = 50;

// GET /api/rss - List current user's subscribed feeds
app.get('/', authMiddleware, async (c) => {
  const userId = c.get('userId');

  // Get user's subscriptions
  const subsSnapshot = await collections.userRssFeeds
    .where('userId', '==', userId)
    .orderBy('addedAt', 'desc')
    .get();

  if (subsSnapshot.empty) {
    return c.json({ feeds: [] });
  }

  // Batch fetch feed details
  const feedIds = subsSnapshot.docs.map((doc) => doc.data().feedId as string);
  const feedMap = new Map<string, RssFeed>();
  const batchSize = 30;

  for (let i = 0; i < feedIds.length; i += batchSize) {
    const batch = feedIds.slice(i, i + batchSize);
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

  const feeds = feedIds
    .map((id) => feedMap.get(id))
    .filter((f): f is RssFeed => f !== null && f !== undefined);

  return c.json({ feeds });
});

// POST /api/rss - Add a new RSS feed URL (validates by fetching immediately)
app.post('/', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const body = await c.req.json<{ url: string }>();

  if (!body.url) {
    return c.json({ error: 'URL is required' }, 400);
  }

  let feedUrl: string;
  try {
    feedUrl = new URL(body.url).toString();
  } catch {
    return c.json({ error: 'Invalid URL format' }, 400);
  }

  // Check if this feed URL already exists in the system
  const existingFeedSnapshot = await collections.rssFeeds
    .where('url', '==', feedUrl)
    .limit(1)
    .get();

  let feedId: string;
  let feedTitle: string | undefined;

  if (!existingFeedSnapshot.empty) {
    // Feed exists — just create subscription if not already subscribed
    feedId = existingFeedSnapshot.docs[0].id;
    const feedData = existingFeedSnapshot.docs[0].data();
    feedTitle = feedData.title as string | undefined;

    const existingSub = await collections.userRssFeeds
      .where('userId', '==', userId)
      .where('feedId', '==', feedId)
      .limit(1)
      .get();

    if (!existingSub.empty) {
      return c.json({ error: 'Already subscribed to this feed' }, 409);
    }
  } else {
    // New feed — fetch and validate before storing
    let parsed;
    try {
      parsed = await fetchAndParseFeed(feedUrl);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      console.error(`RSS feed validation failed for ${feedUrl}:`, msg);
      return c.json({ error: `Invalid RSS feed: ${msg}` }, 400);
    }

    feedId = randomUUID();
    feedTitle = parsed.title;
    const now = new Date();

    // Store the feed
    const newFeed: Omit<RssFeed, 'id'> = {
      url: feedUrl,
      title: parsed.title,
      lastFetchedAt: now,
      addedAt: now,
    };
    await collections.rssFeeds.doc(feedId).set(newFeed);

    // Import initial entries
    console.log(`Importing ${parsed.entries.length} entries for feed ${feedId}`);
    let importedCount = 0;
    for (const entry of parsed.entries) {
      try {
        const canonicalUrl = normalizeUrl(entry.url);
        const urlHash = hashUrl(canonicalUrl);

        // Check for duplicate entry
        const existingEntry = await collections.rssFeedEntries
          .where('urlHash', '==', urlHash)
          .where('feedId', '==', feedId)
          .limit(1)
          .get();

        if (existingEntry.empty) {
          const entryId = randomUUID();
          const feedEntry: Record<string, unknown> = {
            feedId,
            title: entry.title,
            url: entry.url,
            urlHash,
            publishedAt: entry.publishedAt,
            feedTitle: parsed.title,
          };
          if (entry.author) feedEntry.author = entry.author;
          if (entry.summary) feedEntry.summary = entry.summary;
          await collections.rssFeedEntries.doc(entryId).set(feedEntry);
          importedCount++;
        }
      } catch (err) {
        console.error(`Failed to import entry "${entry.title}":`, err);
      }
    }
    console.log(`Imported ${importedCount}/${parsed.entries.length} entries`);
  }

  // Create user subscription
  const subId = randomUUID();
  const subscription: Omit<UserRssFeed, 'id'> = {
    userId,
    feedId,
    addedAt: new Date(),
  };
  await collections.userRssFeeds.doc(subId).set(subscription);

  return c.json({
    id: feedId,
    url: feedUrl,
    title: feedTitle,
    subscriptionId: subId,
  }, 201);
});

// DELETE /api/rss/:id - Unsubscribe from a feed
app.delete('/:id', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const feedId = c.req.param('id');

  const subSnapshot = await collections.userRssFeeds
    .where('userId', '==', userId)
    .where('feedId', '==', feedId)
    .limit(1)
    .get();

  if (subSnapshot.empty) {
    return c.json({ error: 'Not subscribed to this feed' }, 404);
  }

  await subSnapshot.docs[0].ref.delete();
  return c.json({ success: true });
});

// GET /api/rss/entries - List feed entries from user's subscribed feeds
app.get('/entries', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const page = Math.max(1, parseInt(c.req.query('page') || '1', 10));

  // Get user's subscribed feed IDs
  const subsSnapshot = await collections.userRssFeeds
    .where('userId', '==', userId)
    .get();

  if (subsSnapshot.empty) {
    return c.json({ entries: [], total: 0, page: 1, totalPages: 0 });
  }

  const feedIds = subsSnapshot.docs.map((doc) => doc.data().feedId as string);

  // Firestore 'in' queries limited to 30
  let allEntries: (RssFeedEntry & { isNew?: boolean })[] = [];

  // Determine "new" threshold: entries from the last 6 hours
  const newThreshold = new Date();
  newThreshold.setHours(newThreshold.getHours() - 6);

  for (let i = 0; i < feedIds.length; i += 30) {
    const batch = feedIds.slice(i, i + 30);
    const entriesSnapshot = await collections.rssFeedEntries
      .where('feedId', 'in', batch)
      .orderBy('publishedAt', 'desc')
      .limit(200) // cap per batch
      .get();

    for (const doc of entriesSnapshot.docs) {
      const data = doc.data();
      const publishedAt = data.publishedAt
        ? (data.publishedAt as FirebaseFirestore.Timestamp).toDate()
        : new Date();

      allEntries.push({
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

  // Sort all entries by publishedAt descending
  allEntries.sort(
    (a, b) => b.publishedAt.getTime() - a.publishedAt.getTime()
  );

  const total = allEntries.length;
  const totalPages = Math.ceil(total / ENTRIES_PAGE_SIZE);
  const offset = (page - 1) * ENTRIES_PAGE_SIZE;
  const paged = allEntries.slice(offset, offset + ENTRIES_PAGE_SIZE);

  return c.json({
    entries: paged.map((e) => ({
      ...e,
      publishedAt: e.publishedAt.toISOString(),
    })),
    total,
    page,
    totalPages,
  });
});

// POST /api/rss/entries/:id/add - Add a feed entry to user's article list
app.post('/entries/:id/add', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const entryId = c.req.param('id');

  // Fetch the entry
  const entryDoc = await collections.rssFeedEntries.doc(entryId).get();
  if (!entryDoc.exists) {
    return c.json({ error: 'Feed entry not found' }, 404);
  }

  const entryData = entryDoc.data()!;
  const entryUrl = entryData.url as string;
  const entryTitle = entryData.title as string;

  // Normalize and hash URL
  let canonicalUrl: string;
  try {
    canonicalUrl = normalizeUrl(entryUrl);
  } catch {
    return c.json({ error: 'Invalid entry URL' }, 400);
  }

  const urlHash = hashUrl(canonicalUrl);
  const hostname = extractHostname(entryUrl);
  const now = new Date();

  // Check if article already exists
  const existingArticle = await collections.articles
    .where('urlHash', '==', urlHash)
    .limit(1)
    .get();

  let articleId: string;

  let existingTags: string[] | undefined;

  if (!existingArticle.empty) {
    articleId = existingArticle.docs[0].id;
    existingTags = existingArticle.docs[0].data().tags as string[] | undefined;

    // Check if user already has this article
    const existingUserArticle = await collections.userArticles
      .where('userId', '==', userId)
      .where('articleId', '==', articleId)
      .limit(1)
      .get();

    if (!existingUserArticle.empty) {
      return c.json({ message: 'Article already in your list' }, 200);
    }
  } else {
    // Create new article
    articleId = randomUUID();
    const article: Omit<Article, 'id'> = {
      url: entryUrl,
      canonicalUrl,
      urlHash,
      title: entryTitle,
      hostname,
      status: 'pending',
      addedAt: now,
    };
    await collections.articles.doc(articleId).set(article);
  }

  // Create user_article junction
  const userArticleId = randomUUID();
  const userArticle: Omit<UserArticle, 'id'> = {
    userId,
    articleId,
    status: 'pending',
    addedAt: now,
    ...(existingTags && { tags: existingTags }),
  };
  await collections.userArticles.doc(userArticleId).set(userArticle);

  return c.json({ success: true, articleId }, 201);
});

function extractHostname(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return 'unknown';
  }
}

export { app as rssRoutes };
