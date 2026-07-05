/** @jsxImportSource hono/jsx */
import { Hono } from 'hono';
import { authMiddleware } from '../lib/auth.js';
import { collections } from '../lib/firestore.js';
import type { DailyDigest, Article } from '@tldl/shared';
import { parseTranscriptSlug } from '@tldl/shared';
import type { AppVariables } from '../lib/types.js';
import { TranscriptPage } from '../view/transcript.js';

const app = new Hono<{ Variables: AppVariables }>();

// GET /transcript/:slug - Transcript page
// Supports YYYY-MM-DD (first episode) and YYYY-MM-DD-N (Nth episode)
app.get('/:slug', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const slug = c.req.param('slug');
  const { date, index } = parseTranscriptSlug(slug);

  // Fetch digests for this date, ordered by creation time
  const digestSnapshot = await collections.dailyDigests
    .where('userId', '==', userId)
    .where('date', '==', date)
    .orderBy('createdAt', 'asc')
    .get();

  if (digestSnapshot.empty || digestSnapshot.size < index) {
    return c.json({ error: 'Episode not found' }, 404);
  }

  // Pick the Nth episode (1-based index)
  const digestDoc = digestSnapshot.docs[index - 1];
  const digestData = digestDoc.data();
  const digest = {
    id: digestDoc.id,
    ...digestData,
    isFavorite: (digestData.isFavorite as boolean | undefined) || false,
  } as DailyDigest & { isFavorite: boolean };

  // Fetch articles for this digest
  interface TranscriptArticle extends Article {
    isFavorite: boolean;
    isAddedToday: boolean;
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const articles: TranscriptArticle[] = [];
  for (const articleId of digest.articleIds) {
    const articleDoc = await collections.articles.doc(articleId).get();
    if (articleDoc.exists) {
      // Fetch user_article to get favorite status and addedAt
      const userArticleSnapshot = await collections.userArticles
        .where('userId', '==', userId)
        .where('articleId', '==', articleId)
        .orderBy('addedAt', 'desc')
        .limit(1)
        .get();

      let isFavorite = false;
      let isAddedToday = false;
      if (!userArticleSnapshot.empty) {
        const ua = userArticleSnapshot.docs[0].data();
        isFavorite = (ua.isFavorite as boolean | undefined) || false;
        const addedDate = (ua.addedAt as FirebaseFirestore.Timestamp).toDate();
        addedDate.setHours(0, 0, 0, 0);
        isAddedToday = addedDate.getTime() === today.getTime();
      }

      articles.push({
        id: articleDoc.id,
        ...articleDoc.data(),
        isFavorite,
        isAddedToday,
      } as TranscriptArticle);
    }
  }

  const user = c.get('user');
  return c.html(<TranscriptPage user={user} digest={digest} articles={articles} />);
});

export { app as transcriptRoutes };
