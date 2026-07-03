/**
 * Batch B: Daily Podcast Generator Job
 *
 * Runs hourly but only generates podcasts for users whose scheduled time matches.
 * For each eligible user:
 * 1. Fetch summarized articles
 * 2. Generate podcast script (3-stage process)
 * 3. Generate audio with Gemini TTS
 * 4. Upload to GCS
 * 5. Create daily digest record
 * 6. Mark articles as podcasted
 */

import './lib/env.js';
import { validateEncryptionKey } from '@tldl/shared';

try {
  validateEncryptionKey();
} catch (err) {
  console.error('FATAL: ENCRYPTION_KEY missing or invalid:', err instanceof Error ? err.message : err);
  process.exit(1);
}

import { randomUUID } from 'crypto';
import { writeFileSync, existsSync, mkdirSync, readFileSync } from 'fs';
import { collections, db } from './lib/firestore.js';
import { parseUserArg } from './lib/cli.js';
import { withJobRun } from './lib/job-run.js';
import { uploadAudio, fetchSummary } from './lib/storage.js';
import { generatePodcastScript, generateAudio, generateShowNotes, generateLrc } from './lib/gemini.js';
import { classifyGeminiError } from './lib/gemini-errors.js';
import { parseBuffer } from 'music-metadata';
import {
  decrypt,
  createNotification,
  EncryptionError,
} from '@tldl/shared';
import type { Article, DailyDigest, LanguageOption, EncryptedBlob } from '@tldl/shared';

async function main() {
  const forceRun = process.argv.includes('--force');
  const forceUserId = parseUserArg();

  console.log('🎙️ Starting podcaster job...');
  if (forceUserId) {
    console.log(`⚡ Force mode for user: ${forceUserId}`);
  } else if (forceRun) {
    console.log('⚡ Force mode enabled - bypassing schedule check');
  }
  const startTime = Date.now();

  // Get current hour in different timezones
  const now = new Date();
  const currentHourUTC = now.getUTCHours(); // Number 0-23
  const todayDate = now.toISOString().split('T')[0]; // YYYY-MM-DD

  console.log(`⏰ Current UTC hour: ${currentHourUTC}`);
  console.log(`📅 Today's date: ${todayDate}`);

  try {
    // Find users to process
    let usersSnapshot;
    if (forceUserId) {
      // Single user mode: fetch specific user
      const userDoc = await collections.users.doc(forceUserId).get();
      if (!userDoc.exists) {
        console.error(`❌ User not found: ${forceUserId}`);
        process.exit(1);
      }
      usersSnapshot = { docs: [userDoc], size: 1, empty: false };
    } else if (forceRun) {
      // Force mode: get all users
      usersSnapshot = await collections.users.get();
    } else {
      // Normal mode: only users scheduled for this hour (stored as number)
      usersSnapshot = await collections.users
        .where('podcastConfig.time', '==', currentHourUTC)
        .get();
    }

    console.log(`👥 Found ${usersSnapshot.size} user(s)${forceRun || forceUserId ? '' : ' scheduled for this hour'}`);

    if (usersSnapshot.empty) {
      console.log('✅ No users scheduled for this hour');
      return;
    }

    let successCount = 0;
    let errorCount = 0;
    let skippedCount = 0;

    for (const userDoc of usersSnapshot.docs) {
      const userId = userDoc.id;
      const userData = userDoc.data();
      const language = (userData?.podcastConfig?.language as LanguageOption) || 'en';

      console.log(`\n👤 Processing user: ${userId}`);

      try {
        // Resolve the user's Gemini key; skip + notify if absent/invalid.
        const blob = userData?.geminiApiKey as EncryptedBlob | undefined;
        let apiKey: string;
        if (!blob) {
          await createNotification(db, userId, 'gemini_key_missing',
            'Configure your Gemini API key in Settings to generate podcasts.');
          console.log('   ⏭️ no Gemini key, skipping');
          skippedCount++;
          continue;
        }
        try {
          apiKey = decrypt(blob);
        } catch (err) {
          if (err instanceof EncryptionError) {
            await createNotification(db, userId, 'gemini_key_invalid',
              'Your stored Gemini API key could not be decrypted. Please re-enter it in Settings.');
            skippedCount++;
            continue;
          }
          throw err;
        }

        // Fetch user's pending articles via junction table
        const userArticlesSnapshot = await collections.userArticles
          .where('userId', '==', userId)
          .where('status', '==', 'pending')
          .orderBy('addedAt', 'desc')
          .limit(20)
          .get();

        if (userArticlesSnapshot.empty) {
          console.log('   ⏭️ No pending articles, skipping');
          skippedCount++;
          continue;
        }

        // Batch fetch articles
        const articleIds = userArticlesSnapshot.docs.map(
          (doc) => doc.data().articleId as string
        );

        const articleMap = new Map<string, Article>();
        const batchSize = 30;

        for (let i = 0; i < articleIds.length; i += batchSize) {
          const batch = articleIds.slice(i, i + batchSize);
          const articlesSnapshot = await collections.articles
            .where('__name__', 'in', batch)
            .get();

          for (const doc of articlesSnapshot.docs) {
            const data = doc.data();
            articleMap.set(doc.id, {
              id: doc.id,
              url: data.url as string,
              canonicalUrl: data.canonicalUrl as string,
              urlHash: data.urlHash as string,
              title: data.title as string,
              hostname: data.hostname as string,
              fullText: data.fullText as string | undefined,
              summary: data.summary as string | undefined,
              summaryUrl: data.summaryUrl as string | undefined,
              summaryGcsPath: data.summaryGcsPath as string | undefined,
              status: data.status as Article['status'],
              addedAt: (data.addedAt as FirebaseFirestore.Timestamp).toDate(),
              errorLog: data.errorLog as string | undefined,
              tags: data.tags as string[] | undefined,
            });
          }
        }

        // Filter to only summarized articles (global status)
        // and pair with their UserArticle IDs for later update
        const articlesToProcess: Array<{
          article: Article;
          userArticleId: string;
        }> = [];

        for (const doc of userArticlesSnapshot.docs) {
          const userArticle = doc.data();
          const article = articleMap.get(userArticle.articleId as string);

          if (article && article.status === 'summarized') {
            articlesToProcess.push({
              article,
              userArticleId: doc.id,
            });
          }
        }

        if (articlesToProcess.length === 0) {
          console.log('   ⏭️ No summarized articles ready, skipping');
          skippedCount++;
          continue;
        }

        const articles = articlesToProcess.map((a) => a.article);
        console.log(`   📚 Found ${articles.length} summarized articles`);

        // Step 1: Generate podcast script
        console.log('   ⏳ Generating script...');
        const summaries = await Promise.all(articles.map(async a => {
          let summaryText = a.summary || '';
          if (a.summaryGcsPath) {
            try {
              summaryText = await fetchSummary(a.summaryGcsPath);
            } catch (err) {
              console.warn(`   ⚠️  Could not fetch summary from GCS for ${a.id}, falling back to inline`);
            }
          }
          return {
            title: a.title,
            hostname: a.hostname,
            summary: summaryText,
          };
        }));

        const { title: episodeTitle, script } = await generatePodcastScript(apiKey, summaries, language);
        console.log(`   ✅ Generated script (${script.length} chars), title: "${episodeTitle}"`);

        // Step 1b: Generate show notes
        console.log('   ⏳ Generating show notes...');
        const showNotes = generateShowNotes(articles.map(a => ({
          title: a.title,
          url: a.url,
          hostname: a.hostname,
          summary: a.summary,
        })), language);
        console.log('   ✅ Generated show notes');

        // Step 2: Generate audio (with tmp cache)
        const tmpDir = '/tmp/tldl-podcasts';
        const tmpFileName = `${userId}_${todayDate}`;
        const tmpAudioPath = `${tmpDir}/${tmpFileName}.mp3`;
        const tmpMetaPath = `${tmpDir}/${tmpFileName}.json`;

        let audioBuffer: Buffer;
        let chunkDurations: number[] = [];
        let cachedLrc: string | undefined;

        if (existsSync(tmpAudioPath) && existsSync(tmpMetaPath)) {
          console.log('   📦 Found cached audio, reusing...');
          audioBuffer = readFileSync(tmpAudioPath);
          const meta = JSON.parse(readFileSync(tmpMetaPath, 'utf-8'));
          chunkDurations = meta.chunkDurations || [];
          cachedLrc = meta.lrc;
        } else {
          console.log('   ⏳ Generating audio...');
          const result = await generateAudio(apiKey, script, language);
          audioBuffer = result.buffer;
          chunkDurations = result.chunkDurations;
          console.log(`   ✅ Generated audio (${(audioBuffer.length / 1024).toFixed(1)} KB)`);
        }

        // Step 2b: Calculate duration
        let durationSeconds: number | undefined;
        try {
          const metadata = await parseBuffer(audioBuffer, 'audio/mpeg');
          durationSeconds = metadata.format.duration;
          console.log(`   ⏱️  Audio duration: ${durationSeconds?.toFixed(1)}s`);
        } catch (err) {
          console.warn('   ⚠️  Could not calculate audio duration:', err);
        }

        // Step 2c: Generate or reuse LRC timing data
        let lrc: string;
        if (cachedLrc) {
          lrc = cachedLrc;
          console.log(`   🎵 Reused cached LRC (${JSON.parse(lrc).length} paragraphs)`);
        } else {
          lrc = generateLrc(script, chunkDurations, language);
          console.log(`   🎵 Generated LRC with ${JSON.parse(lrc).length} paragraphs`);
        }

        // Step 3: Upload to GCS
        let audioUrl = '';
        try {
          console.log('   🌐 Uploading to GCS...');
          audioUrl = await uploadAudio(userId, todayDate, audioBuffer);
          console.log(`   ✅ Uploaded: ${audioUrl}`);
        } catch (err) {
          console.warn(`   ⚠️ GCS upload failed, keeping local copy.`, err instanceof Error ? err.message : String(err));
        }

        // Cache to tmp for next run
        if (!existsSync(tmpAudioPath)) {
          if (!existsSync(tmpDir)) mkdirSync(tmpDir, { recursive: true });
          writeFileSync(tmpAudioPath, audioBuffer);
          writeFileSync(tmpMetaPath, JSON.stringify({ chunkDurations, lrc }));
          console.log(`   💾 Cached to: ${tmpAudioPath}`);
        }

        // Step 4: Create digest record
        // Count existing digests for today to determine the index
        const existingDigestsSnapshot = await collections.dailyDigests
          .where('userId', '==', userId)
          .where('date', '==', todayDate)
          .get();
        const episodeIndex = existingDigestsSnapshot.size + 1;

        const digestId = randomUUID();
        const digest: Omit<DailyDigest, 'id'> = {
          userId,
          date: todayDate,
          title: episodeTitle,
          audioGcsPath: `podcasts/${userId}/${todayDate}${episodeIndex > 1 ? `-${episodeIndex}` : ''}.mp3`,
          audioUrl,
          script,
          showNotes,
          articleIds: articles.map(a => a.id),
          duration: durationSeconds,
          lrc,
          createdAt: new Date(),
          tags: Array.from(new Set(articles.flatMap(a => a.tags || []))),
          index: episodeIndex,
        };

        await collections.dailyDigests.doc(digestId).set(digest);
        console.log('   ✅ Created digest record');

        // Step 5: Mark user_articles as podcasted (per-user status)
        const batch = db.batch();
        for (const item of articlesToProcess) {
          batch.update(collections.userArticles.doc(item.userArticleId), {
            status: 'podcasted',
          });
        }
        await batch.commit();
        console.log(`   ✅ Marked ${articlesToProcess.length} user articles as podcasted`);

        successCount++;

      } catch (error) {
        const classified = classifyGeminiError(error);
        console.error(`   ❌ ${classified.type}: ${classified.message}`);

        // Distinguish TTS vs script failures by phase — heuristic: if `audioBuffer`
        // would have been computed we mark tts_failed, otherwise podcast_failed.
        // (Since we don't thread that state out, use the error message as a hint.)
        const isTts = /TTS|audio|speech/i.test(classified.message);

        if (classified.type === 'gemini_key_invalid') {
          await createNotification(db, userId, 'gemini_key_invalid',
            'Gemini rejected your API key while generating your podcast. Update it in Settings.',
            { context: { date: todayDate } });
        } else if (classified.type === 'quota_exceeded') {
          await createNotification(db, userId, 'quota_exceeded',
            'Your Gemini quota was exceeded while generating your podcast.',
            { context: { date: todayDate } });
        } else if (isTts) {
          await createNotification(db, userId, 'tts_failed',
            'TTS failed while generating your podcast. Check server logs for details.',
            { context: { date: todayDate } });
        } else {
          await createNotification(db, userId, 'podcast_failed',
            'Podcast generation failed. Check server logs for details.',
            { context: { date: todayDate } });
        }

        errorCount++;
      }
    }

    const duration = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log(`\n📊 Summary:`);
    console.log(`   ✅ Success: ${successCount}`);
    console.log(`   ⏭️ Skipped: ${skippedCount}`);
    console.log(`   ❌ Errors: ${errorCount}`);
    console.log(`   ⏱️  Duration: ${duration}s`);

  } catch (error) {
    console.error('❌ Job failed:', error);
    process.exit(1);
  }

  console.log('✅ Podcaster job complete');
}

withJobRun(main).catch((err) => {
  console.error('Podcaster job failed:', err);
  process.exit(1);
});
