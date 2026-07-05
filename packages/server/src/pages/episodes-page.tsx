/** @jsxImportSource hono/jsx */
import { Hono } from 'hono';
import { authMiddleware } from '../lib/auth.js';
import { collections } from '../lib/firestore.js';
import type { AppVariables } from '../lib/types.js';
import { EpisodesPage } from '../view/episodes-page.js';
import type { DisplayEpisode } from '../view/episodes-page.js';

const app = new Hono<{ Variables: AppVariables }>();

const PAGE_SIZE = 20;

// Helper function to fetch paginated episodes
async function fetchEpisodes(userId: string, page: number, favoritesOnly = false, tag?: string) {
  // Get total count
  let countQuery = collections.dailyDigests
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
    return { episodes: [], total: 0, page: 1, totalPages: 0 };
  }

  const totalPages = Math.ceil(total / PAGE_SIZE);
  const offset = (page - 1) * PAGE_SIZE;

  // Fetch episodes with pagination
  let query = collections.dailyDigests
    .where('userId', '==', userId) as FirebaseFirestore.Query;
  if (favoritesOnly) {
    query = query.where('isFavorite', '==', true);
  }
  if (tag) {
    query = query.where('tags', 'array-contains', tag);
  }
  const snapshot = await query
    .orderBy('createdAt', 'desc')
    .offset(offset)
    .limit(PAGE_SIZE)
    .get();

  if (snapshot.empty) {
    return { episodes: [], total, page, totalPages };
  }

  const episodes: DisplayEpisode[] = snapshot.docs.map((doc) => {
    const data = doc.data();
    return {
      id: doc.id,
      userId: data.userId as string,
      date: data.date as string,
      title: data.title as string | undefined,
      audioGcsPath: data.audioGcsPath as string,
      audioUrl: data.audioUrl as string,
      script: data.script as string,
      showNotes: data.showNotes as string,
      articleIds: data.articleIds as string[],
      duration: data.duration as number | undefined,
      createdAt: (data.createdAt as FirebaseFirestore.Timestamp).toDate(),
      isFavorite: (data.isFavorite as boolean | undefined) || false,
      tags: data.tags as string[] | undefined,
      index: data.index as number | undefined,
    };
  });

  return { episodes, total, page, totalPages };
}

// GET /episodes - HTML page with all episodes
app.get('/', authMiddleware, async (c) => {
  const user = c.get('user');
  const userId = c.get('userId');
  const page = Math.max(1, parseInt(c.req.query('page') || '1', 10));
  const favoritesOnly = c.req.query('favorites') === 'true';
  const tag = c.req.query('tag') || undefined;

  const { episodes, total, totalPages } = await fetchEpisodes(userId, page, favoritesOnly, tag);

  return c.html(
    <EpisodesPage
      user={user}
      episodes={episodes}
      currentPage={page}
      totalPages={totalPages}
      total={total}
      favoritesOnly={favoritesOnly}
      tag={tag}
    />
  );
});

export { app as episodesPageRoutes };
