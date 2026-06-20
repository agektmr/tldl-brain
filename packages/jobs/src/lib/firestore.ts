import { Firestore } from '@google-cloud/firestore';

// When FIRESTORE_EMULATOR_HOST is set, the SDK automatically connects to the emulator
const db = new Firestore({
  projectId: process.env.GOOGLE_CLOUD_PROJECT || 'tldl-brain',
});

export const collections = {
  // tldl-brain wiki collections
  wikiPages: db.collection('wiki_pages'),
  wikiRaw: db.collection('wiki_raw'),
  wikiLog: db.collection('wiki_log'),
  podcastScripts: db.collection('podcast_scripts'),
  sources: db.collection('sources'),
  
  // Legacy tldl-app collections (for migration/read-only access if needed)
  users: db.collection('users'),
  articles: db.collection('articles'),
  userArticles: db.collection('user_articles'),
  credentials: db.collection('credentials'),
  dailyDigests: db.collection('daily_digests'),
  rssFeeds: db.collection('rss_feeds'),
  userRssFeeds: db.collection('user_rss_feeds'),
  rssFeedEntries: db.collection('rss_feed_entries'),
  userNotifications: db.collection('user_notifications'),
  jobRuns: db.collection('job_runs'),
};

export { db };
