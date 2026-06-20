/**
 * Migration Script: Multi-User Article Ownership
 *
 * This script migrates from single-user article ownership (userId on articles)
 * to multi-user ownership via user_articles junction table.
 *
 * Migration steps:
 * 1. For each existing article:
 *    - Generate canonicalUrl and urlHash
 *    - Create UserArticle junction record
 *    - Map 'podcasted' status: Article -> 'summarized', UserArticle -> 'podcasted'
 * 2. Handle duplicates by urlHash:
 *    - Keep earliest article
 *    - Merge userIds into multiple UserArticle records
 *    - Delete duplicate articles
 *
 * Run with: npx tsx src/migrate-multi-user.ts
 * Dry run:  npx tsx src/migrate-multi-user.ts --dry-run
 */

import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import { randomUUID } from 'crypto';

// Load .env from monorepo root
const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(__dirname, '../../../.env'), override: true });

import { collections } from './lib/firestore.js';
import { normalizeUrl, hashUrl } from '@tldl/shared';
import type { Article, UserArticle } from '@tldl/shared';

interface OldArticle {
  id: string;
  userId: string;
  url: string;
  title: string;
  hostname: string;
  fullText?: string;
  summary?: string;
  status: 'pending' | 'summarized' | 'podcasted' | 'failed';
  addedAt: FirebaseFirestore.Timestamp;
  errorLog?: string;
}

async function main() {
  const isDryRun = process.argv.includes('--dry-run');

  console.log('🔄 Starting multi-user article migration...');
  if (isDryRun) {
    console.log('🔍 DRY RUN MODE - No changes will be made');
  }

  const startTime = Date.now();

  try {
    // Fetch all articles
    console.log('📚 Fetching all articles...');
    const articlesSnapshot = await collections.articles.get();
    console.log(`   Found ${articlesSnapshot.size} articles`);

    if (articlesSnapshot.empty) {
      console.log('✅ No articles to migrate');
      return;
    }

    // Group articles by normalized URL hash for deduplication
    const articlesByHash = new Map<
      string,
      Array<{
        doc: FirebaseFirestore.QueryDocumentSnapshot;
        article: OldArticle;
        canonicalUrl: string;
        urlHash: string;
      }>
    >();

    console.log('🔗 Normalizing URLs and detecting duplicates...');

    for (const doc of articlesSnapshot.docs) {
      const data = doc.data();
      const article: OldArticle = {
        id: doc.id,
        userId: data.userId as string,
        url: data.url as string,
        title: data.title as string,
        hostname: data.hostname as string,
        fullText: data.fullText as string | undefined,
        summary: data.summary as string | undefined,
        status: data.status as OldArticle['status'],
        addedAt: data.addedAt as FirebaseFirestore.Timestamp,
        errorLog: data.errorLog as string | undefined,
      };

      // Generate canonical URL and hash
      let canonicalUrl: string;
      try {
        canonicalUrl = normalizeUrl(article.url);
      } catch {
        // If URL is invalid, use it as-is
        canonicalUrl = article.url;
      }
      const urlHash = hashUrl(canonicalUrl);

      const existing = articlesByHash.get(urlHash) || [];
      existing.push({ doc, article, canonicalUrl, urlHash });
      articlesByHash.set(urlHash, existing);
    }

    // Count duplicates
    const duplicateGroups = [...articlesByHash.values()].filter(
      (group) => group.length > 1
    );
    console.log(`   Found ${duplicateGroups.length} groups of duplicate URLs`);

    // Process each unique URL
    let updatedArticles = 0;
    let createdUserArticles = 0;
    let deletedDuplicates = 0;

    console.log('📝 Processing articles...');

    for (const [, group] of articlesByHash) {
      // Sort by addedAt to keep the earliest article
      group.sort(
        (a, b) => a.article.addedAt.toMillis() - b.article.addedAt.toMillis()
      );

      const primary = group[0];
      const duplicates = group.slice(1);

      // Map old status to new statuses
      // 'podcasted' -> article: 'summarized', userArticle: 'podcasted'
      // other statuses map directly
      const mapArticleStatus = (
        oldStatus: OldArticle['status']
      ): Article['status'] => {
        if (oldStatus === 'podcasted') return 'summarized';
        return oldStatus;
      };

      const mapUserArticleStatus = (
        oldStatus: OldArticle['status']
      ): UserArticle['status'] => {
        if (oldStatus === 'podcasted') return 'podcasted';
        return 'pending';
      };

      if (!isDryRun) {
        // Update primary article with new fields
        await collections.articles.doc(primary.article.id).update({
          canonicalUrl: primary.canonicalUrl,
          urlHash: primary.urlHash,
          status: mapArticleStatus(primary.article.status),
        });

        // Create UserArticle for primary
        const userArticleId = randomUUID();
        const userArticle: Omit<UserArticle, 'id'> = {
          userId: primary.article.userId,
          articleId: primary.article.id,
          status: mapUserArticleStatus(primary.article.status),
          addedAt: primary.article.addedAt.toDate(),
        };
        await collections.userArticles.doc(userArticleId).set(userArticle);
        createdUserArticles++;

        // Process duplicates: create UserArticles and delete articles
        for (const dup of duplicates) {
          // Create UserArticle pointing to primary article
          const dupUserArticleId = randomUUID();
          const dupUserArticle: Omit<UserArticle, 'id'> = {
            userId: dup.article.userId,
            articleId: primary.article.id, // Point to primary
            status: mapUserArticleStatus(dup.article.status),
            addedAt: dup.article.addedAt.toDate(),
          };
          await collections.userArticles.doc(dupUserArticleId).set(dupUserArticle);
          createdUserArticles++;

          // Delete duplicate article
          await collections.articles.doc(dup.article.id).delete();
          deletedDuplicates++;
        }

        updatedArticles++;
      } else {
        // Dry run - just log what would happen
        console.log(`   Would update article ${primary.article.id}`);
        console.log(`     - Add canonicalUrl: ${primary.canonicalUrl}`);
        console.log(`     - Add urlHash: ${primary.urlHash}`);
        console.log(
          `     - Status: ${primary.article.status} -> ${mapArticleStatus(primary.article.status)}`
        );
        console.log(
          `     - Create UserArticle for user ${primary.article.userId}`
        );

        for (const dup of duplicates) {
          console.log(`   Would merge duplicate ${dup.article.id}`);
          console.log(`     - User: ${dup.article.userId}`);
          console.log(`     - Will be linked to primary article`);
          console.log(`     - Duplicate article will be deleted`);
        }

        updatedArticles++;
        createdUserArticles += group.length;
        deletedDuplicates += duplicates.length;
      }

      // Progress indicator
      if (updatedArticles % 100 === 0) {
        console.log(`   Processed ${updatedArticles} unique URLs...`);
      }
    }

    const duration = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log(`\n📊 Migration Summary:`);
    console.log(`   📝 Articles updated: ${updatedArticles}`);
    console.log(`   🔗 UserArticles created: ${createdUserArticles}`);
    console.log(`   🗑️  Duplicates deleted: ${deletedDuplicates}`);
    console.log(`   ⏱️  Duration: ${duration}s`);

    if (isDryRun) {
      console.log(
        '\n🔍 This was a DRY RUN. Run without --dry-run to apply changes.'
      );
    } else {
      console.log('\n✅ Migration complete!');
      console.log(
        '⚠️  Remember to remove the userId field from articles after verifying.'
      );
    }
  } catch (error) {
    console.error('❌ Migration failed:', error);
    process.exit(1);
  }
}

main();
