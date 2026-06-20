/**
 * Migrate Summaries to GCS
 *
 * One-off batch script that finds all articles with an inline `summary` field
 * but no `summaryGcsPath`, uploads the summary as a markdown file to GCS,
 * and updates the Firestore document with the new GCS path and URL.
 */

import './lib/env.js';
import { collections } from './lib/firestore.js';
import { uploadSummary } from './lib/storage.js';
import { generateSlug, summaryGcsPath } from '@tldl/shared';

const BATCH_SIZE = 100;

async function main() {
  console.log('🔄 Starting summary migration to GCS...');
  const startTime = Date.now();

  let totalMigrated = 0;
  let totalSkipped = 0;
  let totalErrors = 0;
  let lastDoc: FirebaseFirestore.QueryDocumentSnapshot | undefined;

  // Paginate through all summarized articles
  while (true) {
    let query = collections.articles
      .where('status', '==', 'summarized')
      .limit(BATCH_SIZE);

    if (lastDoc) {
      query = query.startAfter(lastDoc);
    }

    const snapshot = await query.get();
    if (snapshot.empty) break;

    console.log(`\n📦 Processing batch of ${snapshot.size} articles...`);

    for (const doc of snapshot.docs) {
      const data = doc.data();

      // Skip articles that already have summaryGcsPath or have no inline summary
      if (data.summaryGcsPath || !data.summary) {
        totalSkipped++;
        continue;
      }

      const title = data.title as string;
      const hostname = data.hostname as string;
      const url = data.url as string;
      const urlHash = data.urlHash as string;
      const summaryText = data.summary as string;
      const tags = data.tags as string[] | undefined;

      try {
        let markdownContent = '---\n';
        markdownContent += `url: ${url}\n`;
        markdownContent += `title: "${title.replace(/"/g, '\\"')}"\n`;
        markdownContent += `date: ${new Date().toISOString()}\n`;
        if (tags && tags.length > 0) {
          markdownContent += 'tags:\n';
          tags.forEach(tag => {
            markdownContent += `  - ${tag}\n`;
          });
        }
        markdownContent += '---\n\n';
        markdownContent += `# ${title}\n\n> Source: [${hostname}](${url})\n\n${summaryText}`;
        const slug = generateSlug(title, urlHash);
        const gcsPath = summaryGcsPath(hostname, slug);
        const summaryUrl = await uploadSummary(gcsPath, markdownContent);

        await collections.articles.doc(doc.id).update({
          summaryUrl,
          summaryGcsPath: gcsPath,
        });

        totalMigrated++;
        console.log(`   ✅ Migrated: ${title.slice(0, 60)}`);
      } catch (error) {
        totalErrors++;
        console.error(`   ❌ Error migrating ${doc.id} (${title}):`, error);
      }
    }

    lastDoc = snapshot.docs[snapshot.docs.length - 1];
  }

  const duration = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`\n📊 Migration complete:`);
  console.log(`   ✅ Migrated: ${totalMigrated}`);
  console.log(`   ⏭️  Skipped: ${totalSkipped}`);
  console.log(`   ❌ Errors: ${totalErrors}`);
  console.log(`   ⏱️  Duration: ${duration}s`);
}

main();
