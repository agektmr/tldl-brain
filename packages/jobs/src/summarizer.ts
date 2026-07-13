/**
 * Batch A: Hourly Summarizer Job — per-user Gemini keys.
 *
 * For each user with pending user_articles:
 * 1. Decrypt their Gemini key (or notify + skip)
 * 2. For each pending article, scrape + summarize with their key
 * 3. Notify on failures, mark articles failed/pending appropriately
 */

import './lib/env.js';
import { validateEncryptionKey } from '@tldl/shared';

try {
  validateEncryptionKey();
} catch (err) {
  console.error('FATAL: ENCRYPTION_KEY missing or invalid:', err instanceof Error ? err.message : err);
  process.exit(1);
}

import { db, collections } from './lib/firestore.js';
import { parseUserArg } from './lib/cli.js';
import { withJobRun } from './lib/job-run.js';
import { scrapeArticle } from './lib/scraper.js';
import { summarizeArticle } from './lib/gemini.js';
import { generateSocialDraft } from './lib/social-draft.js';
import { classifyGeminiError } from './lib/gemini-errors.js';
import { uploadSummary } from './lib/storage.js';
import {
  SUMMARIZER_BATCH_LIMIT,
  resolveCanonicalUrl,
  hashUrl,
  generateSlug,
  summaryGcsPath,
  decrypt,
  createNotification,
  EncryptionError,
} from '@tldl/shared';
import type { EncryptedBlob } from '@tldl/shared';

interface PendingUserArticle {
  userArticleId: string;
  articleId: string;
}

async function resolveUserKey(userId: string, blob?: EncryptedBlob): Promise<string | null> {
  if (!blob) {
    await createNotification(
      db,
      userId,
      'gemini_key_missing',
      'Configure your Gemini API key in Settings to resume processing.',
    );
    return null;
  }
  try {
    return decrypt(blob);
  } catch (err) {
    if (err instanceof EncryptionError) {
      await createNotification(
        db,
        userId,
        'gemini_key_invalid',
        'Your stored Gemini API key could not be decrypted. Please re-enter it in Settings.',
      );
      return null;
    }
    throw err;
  }
}

async function main() {
  console.log('🔄 Starting summarizer job...');
  const forceUserId = parseUserArg();
  if (forceUserId) {
    console.log(`⚡ Force mode for user: ${forceUserId}`);
    const userDoc = await collections.users.doc(forceUserId).get();
    if (!userDoc.exists) {
      console.error(`❌ User not found: ${forceUserId}`);
      process.exit(1);
    }
  }
  const startTime = Date.now();

  try {
    // Fetch pending user_articles grouped by user
    let query = collections.userArticles.where('status', '==', 'pending');
    if (forceUserId) {
      query = query.where('userId', '==', forceUserId);
    }
    const snapshot = await query
      .limit(forceUserId ? SUMMARIZER_BATCH_LIMIT : SUMMARIZER_BATCH_LIMIT * 4)
      .get();

    if (snapshot.empty) {
      console.log('✅ No pending user articles');
      return;
    }

    const byUser = new Map<string, PendingUserArticle[]>();
    for (const doc of snapshot.docs) {
      const data = doc.data();
      const userId = data.userId as string;
      const articleId = data.articleId as string;
      if (!byUser.has(userId)) byUser.set(userId, []);
      byUser.get(userId)!.push({ userArticleId: doc.id, articleId });
    }
    console.log(`👥 ${byUser.size} user(s) with pending articles`);

    let successCount = 0;
    let errorCount = 0;

    for (const [userId, items] of byUser.entries()) {
      const userDoc = await collections.users.doc(userId).get();
      if (!userDoc.exists) {
        console.warn(`  ⚠️ User ${userId} not found, skipping`);
        continue;
      }
      const userData = userDoc.data()!;
      const apiKey = await resolveUserKey(userId, userData.geminiApiKey as EncryptedBlob | undefined);
      if (!apiKey) {
        console.log(`  ⏭️ ${userId}: no valid key, skipped ${items.length} article(s)`);
        continue;
      }

      const capped = items.slice(0, SUMMARIZER_BATCH_LIMIT);
      for (const { userArticleId, articleId } of capped) {
        const articleDoc = await collections.articles.doc(articleId).get();
        if (!articleDoc.exists) continue;
        const data = articleDoc.data()!;
        // If already summarized (shared cache), skip — shared Article is reused.
        if (data.status === 'summarized') continue;
        if (data.status === 'failed') {
          await collections.userArticles.doc(userArticleId).update({ status: 'failed' });
          continue;
        }

        const url = data.url as string;
        const title = data.title as string;
        const hostname = data.hostname as string;

        console.log(`\n📄 [${userId}] ${title}`);
        try {
          let scraped: Awaited<ReturnType<typeof scrapeArticle>>;
          if (data.fullText) {
            console.log('   ⏭️ using pre-fetched fullText, skipping scrape');
            scraped = {
              title: (data.title as string) || title,
              content: data.fullText as string,
            };
          } else {
            scraped = await scrapeArticle(url);
            if (!scraped.content || scraped.content.length < 100) {
              throw new Error('Insufficient content scraped');
            }
          }

          const { summary, tags } = await summarizeArticle(
            apiKey,
            scraped.title || title,
            hostname,
            scraped.content,
          );

          const canonicalResult = resolveCanonicalUrl(url, scraped.linkCanonical, scraped.ogUrl);

          let markdownContent = '---\n';
          markdownContent += `url: ${url}\n`;
          markdownContent += `title: "${(scraped.title || title).replace(/"/g, '\\"')}"\n`;
          markdownContent += `date: ${new Date().toISOString()}\n`;
          if (tags && tags.length > 0) {
            markdownContent += 'tags:\n';
            tags.forEach((tag) => { markdownContent += `  - ${tag}\n`; });
          }
          markdownContent += '---\n\n';
          markdownContent += `# ${scraped.title || title}\n\n> Source: [${hostname}](${url})\n\n${summary}`;

          const slug = generateSlug(scraped.title || title, data.urlHash as string);
          const gcsPath = summaryGcsPath(hostname, slug);
          const summaryUrl = await uploadSummary(gcsPath, markdownContent);

          const updateData: Record<string, unknown> = {
            fullText: scraped.content,
            summaryUrl,
            summaryGcsPath: gcsPath,
            status: 'summarized',
            tags,
          };
          if (canonicalResult.source !== 'normalized') {
            updateData.canonicalUrl = canonicalResult.canonicalUrl;
            updateData.urlHash = hashUrl(canonicalResult.canonicalUrl);
          }
          await collections.articles.doc(articleId).update(updateData);

          if (tags && tags.length > 0) {
            const uaSnapshot = await collections.userArticles
              .where('articleId', '==', articleId)
              .get();
            if (!uaSnapshot.empty) {
              const tagBatch = db.batch();
              for (const uaDoc of uaSnapshot.docs) {
                tagBatch.update(uaDoc.ref, { tags });
              }
              await tagBatch.commit();
            }
          }

          // Generate social post drafts (JA + EN) and save to Firestore
          try {
            const socialDraft = await generateSocialDraft(apiKey, scraped.title || title, hostname, scraped.content);
            await collections.articles.doc(articleId).update({
              socialDraftJa: socialDraft.ja,
              socialDraftEn: socialDraft.en,
              socialStatus: 'draft',
            });
            console.log(`   📝 Social draft generated`);
          } catch (socialErr) {
            console.error('   ⚠️ Social draft generation failed (non-fatal):', socialErr);
          }

          successCount++;
        } catch (err) {
          const classified = classifyGeminiError(err);
          console.error(`   ❌ ${classified.type}: ${classified.message}`);

          await Promise.all([
            collections.articles.doc(articleId).update({
              status: 'failed',
              errorLog: `${classified.type}: ${classified.message}`,
            }),
            collections.userArticles.doc(userArticleId).update({ status: 'failed' }),
          ]);

          if (classified.type === 'gemini_key_invalid') {
            await createNotification(db, userId, 'gemini_key_invalid',
              `Gemini rejected your API key while summarizing "${title}". Update it in Settings.`,
              { context: { articleId, hostname } });
          } else if (classified.type === 'quota_exceeded') {
            await createNotification(db, userId, 'quota_exceeded',
              `Your Gemini quota was exceeded while summarizing "${title}".`,
              { context: { articleId, hostname } });
          } else {
            await createNotification(db, userId, 'summarization_failed',
              `Failed to summarize "${title}". Check server logs for details.`,
              { context: { articleId, hostname } });
          }

          errorCount++;
        }
      }
    }

    const duration = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log(`\n📊 Summary: ✅ ${successCount}  ❌ ${errorCount}  ⏱️ ${duration}s`);
  } catch (error) {
    console.error('❌ Job failed:', error);
    process.exit(1);
  }

  console.log('✅ Summarizer job complete');
}

withJobRun(main).catch((err) => {
  console.error('Summarizer job failed:', err);
  process.exit(1);
});
