/**
 * RSS Fetcher Job
 *
 * Runs every 6 hours to:
 * 1. Fetch all registered RSS feeds
 * 2. Parse and extract new entries
 * 3. Deduplicate entries by URL hash
 * 4. Update feed metadata (lastFetchedAt, title)
 */

import './lib/env.js';
import { collections } from './lib/firestore.js';
import { fetchAndParseFeed, normalizeUrl, hashUrl } from '@tldl/shared';
import { randomUUID } from 'crypto';

async function main() {
  console.log('📡 Starting RSS fetcher job...');
  const startTime = Date.now();

  try {
    // Fetch all RSS feeds
    const feedsSnapshot = await collections.rssFeeds.get();

    console.log(`📚 Found ${feedsSnapshot.size} RSS feeds`);

    if (feedsSnapshot.empty) {
      console.log('✅ No RSS feeds to fetch');
      return;
    }

    let successCount = 0;
    let errorCount = 0;
    let newEntryCount = 0;

    for (const doc of feedsSnapshot.docs) {
      const feedId = doc.id;
      const data = doc.data();
      const feedUrl = data.url as string;

      console.log(`\n📡 Fetching: ${feedUrl}`);

      try {
        const parsed = await fetchAndParseFeed(feedUrl);

        console.log(`   ✅ Parsed ${parsed.entries.length} entries`);

        // Process each entry
        let feedNewEntries = 0;
        for (const entry of parsed.entries) {
          try {
            const canonicalUrl = normalizeUrl(entry.url);
            const urlHash = hashUrl(canonicalUrl);

            // Check for duplicate
            const existing = await collections.rssFeedEntries
              .where('urlHash', '==', urlHash)
              .where('feedId', '==', feedId)
              .limit(1)
              .get();

            if (existing.empty) {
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
              feedNewEntries++;
            }
          } catch (err) {
            console.error(`   ⚠️ Failed to process entry "${entry.title}":`, err);
          }
        }

        console.log(`   📝 New entries: ${feedNewEntries}`);
        newEntryCount += feedNewEntries;

        // Update feed metadata
        await collections.rssFeeds.doc(feedId).update({
          title: parsed.title,
          lastFetchedAt: new Date(),
          lastError: null,
        });

        successCount++;

      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Unknown error';
        console.error(`   ❌ Error fetching feed:`, msg);

        // Update feed with error info
        await collections.rssFeeds.doc(feedId).update({
          lastFetchedAt: new Date(),
          lastError: msg,
        });

        errorCount++;
      }
    }

    const duration = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log(`\n📊 Summary:`);
    console.log(`   ✅ Feeds fetched: ${successCount}`);
    console.log(`   ❌ Feed errors: ${errorCount}`);
    console.log(`   📝 New entries: ${newEntryCount}`);
    console.log(`   ⏱️  Duration: ${duration}s`);

  } catch (error) {
    console.error('❌ Job failed:', error);
    process.exit(1);
  }

  console.log('✅ RSS fetcher job complete');
}

main();
