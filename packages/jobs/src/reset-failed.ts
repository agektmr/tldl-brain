/**
 * Admin script: reset failed user_articles (and their shared articles) back to pending.
 * Run after fixing the root cause of failures so the summarizer can retry.
 *
 * Usage:
 *   pnpm --filter @tldl/jobs reset-failed
 *   pnpm --filter @tldl/jobs reset-failed -- --user <userId>   # scope to one user
 *   pnpm --filter @tldl/jobs reset-failed -- --dry-run
 */

import './lib/env.js';
import { db, collections } from './lib/firestore.js';
import { parseUserArg } from './lib/cli.js';

const isDryRun = process.argv.includes('--dry-run');
const forceUserId = parseUserArg();

async function main() {
  if (isDryRun) console.log('🔍 Dry-run mode — no writes will be made');
  if (forceUserId) console.log(`👤 Scoped to user: ${forceUserId}`);

  let query = collections.userArticles.where('status', '==', 'failed') as FirebaseFirestore.Query;
  if (forceUserId) {
    query = query.where('userId', '==', forceUserId);
  }

  const snapshot = await query.get();

  if (snapshot.empty) {
    console.log('✅ No failed user_articles found');
    return;
  }

  // Collect unique articleIds to also reset the shared article
  const articleIds = new Set<string>();
  for (const doc of snapshot.docs) {
    const articleId = doc.data().articleId as string;
    if (articleId) articleIds.add(articleId);
  }

  console.log(`Found ${snapshot.size} failed user_article(s) across ${articleIds.size} article(s)`);

  if (!isDryRun) {
    // Reset user_articles in batches of 500 (Firestore batch limit)
    const BATCH_SIZE = 500;
    for (let i = 0; i < snapshot.docs.length; i += BATCH_SIZE) {
      const batch = db.batch();
      for (const doc of snapshot.docs.slice(i, i + BATCH_SIZE)) {
        batch.update(doc.ref, { status: 'pending', errorLog: null });
      }
      await batch.commit();
    }

    // Reset the shared articles that are stuck as failed
    const failedArticles = await collections.articles
      .where('status', '==', 'failed')
      .get();

    const toReset = failedArticles.docs.filter((d) => articleIds.has(d.id));
    for (let i = 0; i < toReset.length; i += BATCH_SIZE) {
      const batch = db.batch();
      for (const doc of toReset.slice(i, i + BATCH_SIZE)) {
        batch.update(doc.ref, { status: 'pending', errorLog: null });
      }
      await batch.commit();
    }

    console.log(`✅ Reset ${snapshot.size} user_article(s) and ${toReset.length} article(s) → pending`);
  } else {
    console.log('Would reset:');
    for (const doc of snapshot.docs) {
      const d = doc.data();
      console.log(`  user_article ${doc.id} (userId=${d.userId}, articleId=${d.articleId})`);
    }
    console.log(`  + ${articleIds.size} shared article(s) with status=failed`);
  }
}

main().catch((err) => {
  console.error('❌ reset-failed failed:', err);
  process.exit(1);
});
