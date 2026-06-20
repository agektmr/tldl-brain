import { Firestore } from '@google-cloud/firestore';

// Initialize Firestore
// When FIRESTORE_EMULATOR_HOST is set, the SDK automatically connects to the emulator
const db = new Firestore({
  projectId: process.env.GOOGLE_CLOUD_PROJECT || 'tldl-app',
});

export const collections = {
  // TLDL Brain collections
  sources: db.collection('sources'),
  wikiPages: db.collection('wiki_pages'),
  podcastScripts: db.collection('podcast_scripts'),

  users: db.collection('users'),
  articles: db.collection('articles'),
  userArticles: db.collection('user_articles'),
  credentials: db.collection('credentials'),
  dailyDigests: db.collection('daily_digests'),
  sessions: db.collection('sessions'),
  rssFeeds: db.collection('rss_feeds'),
  userRssFeeds: db.collection('user_rss_feeds'),
  rssFeedEntries: db.collection('rss_feed_entries'),
  webhookEvents: db.collection('webhook_events'),
  userNotifications: db.collection('user_notifications'),
  jobRuns: db.collection('job_runs'),
};

export { db };
