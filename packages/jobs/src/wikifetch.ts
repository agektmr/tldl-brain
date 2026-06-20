/**
 * TLDL Brain — Article Fetcher Job (`wikifetch`, PDD §4.1)
 *
 * Hourly. Consumes /sources docs with status "queued" (enqueued by POST /add,
 * already deduplicated by urlHash), scrapes each with Puppeteer + Readability,
 * writes immutable raw markdown to raw/articles/, and marks the source
 * "fetched" (or "failed"). The Wiki Builder picks up "fetched" sources.
 */
import './lib/env.js';
import { createHash } from 'crypto';
import { collections } from './lib/firestore.js';
import { acquireLease } from './lib/lease.js';
import { scrapeArticle } from './lib/scraper.js';
import { createStorage, wikiPath } from '@tldl/shared/storage';
import { generateSlug, WIKIFETCH_BATCH_LIMIT } from '@tldl/shared';
import type { Source } from '@tldl/shared';

async function main() {
  console.log('📥 Starting wikifetch job...');
  const lease = await acquireLease('wikifetch', 50);
  if (!lease) return;

  const storage = createStorage();
  let fetched = 0;
  let failed = 0;

  try {
    const snapshot = await collections.sources
      .where('status', '==', 'queued')
      .orderBy('queuedAt', 'asc')
      .limit(WIKIFETCH_BATCH_LIMIT)
      .get();

    console.log(`🔗 Found ${snapshot.size} queued source(s)`);

    for (const doc of snapshot.docs) {
      const source = { id: doc.id, ...doc.data() } as Source;
      console.log(`\n🌐 Fetching: ${source.url}`);

      try {
        const scraped = await scrapeArticle(source.url);
        if (!scraped.content || scraped.content.trim().length === 0) {
          throw new Error('Scraper returned empty content');
        }

        const title = scraped.title || source.title || 'Untitled';
        const slug = generateSlug(title, source.urlHash);
        const filePath = wikiPath(source.userId, 'raw', `${slug}.md`);
        const ingested = new Date().toISOString().slice(0, 10);

        const raw = [
          '---',
          `source_id: ${source.id}`,
          `source_url: ${source.url}`,
          `title: ${title.replace(/\n/g, ' ')}`,
          `hostname: ${source.hostname}`,
          `ingested: ${ingested}`,
          '---',
          '',
          `# ${title}`,
          '',
          scraped.content,
          '',
        ].join('\n');

        const sha256 = createHash('sha256').update(scraped.content).digest('hex');
        await storage.writeFile(filePath, raw);

        await doc.ref.update({
          status: 'fetched',
          title,
          filePath,
          sha256,
          fetchedAt: new Date(),
        });
        fetched++;
        console.log(`   ✅ Saved to ${filePath}`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`   ❌ Failed: ${msg}`);
        await doc.ref.update({ status: 'failed', errorLog: msg });
        failed++;
      }
    }

    console.log(`\n📥 wikifetch done — fetched: ${fetched}, failed: ${failed}`);
    await lease.release({ status: 'succeeded', itemsProcessed: fetched });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('❌ wikifetch job failed:', msg);
    await lease.release({ status: 'failed', itemsProcessed: fetched, error: msg });
    process.exit(1);
  }
}

main().then(() => process.exit(0));
