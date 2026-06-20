/**
 * TLDL Brain — Podcast Generator Job (`podcastgen`, PDD §4.3)
 *
 * Hourly; inherits TLDL's podcaster scheduling — generates only for users
 * whose podcastConfig.time matches the current hour (`--force` bypasses).
 * Reads wiki pages updated in the last PODCAST_LOOKBACK_HOURS, synthesizes a
 * briefing script with Gemini, renders audio with Gemini TTS, writes both to
 * the wiki filesystem under podcast/, and records a podcast_scripts doc.
 * Episodes are retained indefinitely (no cleanup job).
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
import { parseBuffer } from 'music-metadata';
import { collections, db } from './lib/firestore.js';
import { acquireLease } from './lib/lease.js';
import { generateBriefingScript } from './lib/gemini-wiki.js';
import { generateAudio, generateLrc } from './lib/gemini.js';
import { createStorage, wikiPath } from '@tldl/shared/storage';
import {
  parseWikiFile,
  decrypt,
  createNotification,
  EncryptionError,
  PODCAST_LOOKBACK_HOURS,
} from '@tldl/shared';
import type { WikiPage, PodcastScript, LanguageOption, EncryptedBlob } from '@tldl/shared';

async function main() {
  const forceRun = process.argv.includes('--force');
  console.log('🎙️ Starting podcastgen job...');

  const lease = await acquireLease('podcastgen', 50);
  if (!lease) return;

  const storage = createStorage();
  let generated = 0;

  try {
    const now = new Date();
    const currentHourUTC = now.getUTCHours();
    const todayDate = now.toISOString().split('T')[0];

    // Inherited from TLDL's podcaster: podcastConfig.time is stored as a UTC
    // hour number; only matching users generate this hour.
    const usersSnapshot = forceRun
      ? await collections.users.get()
      : await collections.users.where('podcastConfig.time', '==', currentHourUTC).get();

    console.log(`👥 Found ${usersSnapshot.size} user(s)${forceRun ? '' : ' scheduled for this hour'}`);

    for (const userDoc of usersSnapshot.docs) {
      const userId = userDoc.id;
      const userData = userDoc.data();
      const language = (userData?.podcastConfig?.language as LanguageOption) || 'en';
      console.log(`\n👤 Processing user: ${userId}`);

      try {
        // Resolve Gemini key: user's encrypted key, falling back to env.
        let apiKey = process.env.GEMINI_API_KEY || '';
        const blob = userData?.geminiApiKey as EncryptedBlob | undefined;
        if (blob) {
          try {
            apiKey = decrypt(blob);
          } catch (err) {
            if (!(err instanceof EncryptionError)) throw err;
            await createNotification(db, userId, 'gemini_key_invalid',
              'Your stored Gemini API key could not be decrypted. Please re-enter it in Settings.');
          }
        }
        if (!apiKey) {
          await createNotification(db, userId, 'gemini_key_missing',
            'Configure your Gemini API key in Settings to generate podcasts.');
          console.log('   ⏭️ no Gemini key, skipping');
          continue;
        }

        // What did THIS user's wiki learn in the lookback window?
        const since = new Date(now.getTime() - PODCAST_LOOKBACK_HOURS * 3600_000);
        const pagesSnapshot = await collections.wikiPages
          .where('userId', '==', userId)
          .where('updatedAt', '>=', since)
          .orderBy('updatedAt', 'desc')
          .get();

        if (pagesSnapshot.empty) {
          console.log('   ⏭️ No wiki updates in the last 24h — nothing to narrate');
          continue;
        }
        console.log(`   📚 ${pagesSnapshot.size} wiki page(s) updated since ${since.toISOString()}`);

        const pageDocs = pagesSnapshot.docs.map((d) => ({ ...(d.data() as WikiPage), id: d.id }));
        const briefingPages = [];
        for (const page of pageDocs) {
          const filePath = wikiPath(userId, page.type, `${page.slug}.md`);
          if (!(await storage.fileExists(filePath))) continue;
          const { body } = parseWikiFile(await storage.readFile(filePath));
          briefingPages.push({ title: page.title, type: page.type, content: body });
        }
        if (briefingPages.length === 0) {
          console.log('   ⏭️ No readable page files, skipping');
          continue;
        }

        // Script → audio → wiki filesystem
        console.log('   ⏳ Generating briefing script...');
        const { title, script } = await generateBriefingScript(apiKey, briefingPages, language);
        console.log(`   ✅ "${title}" (${script.split(/\s+/).length} words)`);

        console.log('   ⏳ Generating audio...');
        const { buffer: audioBuffer, chunkDurations } = await generateAudio(apiKey, script, language);
        console.log(`   ✅ Generated audio (${(audioBuffer.length / 1024).toFixed(1)} KB)`);

        let durationSeconds: number | undefined;
        try {
          const metadata = await parseBuffer(audioBuffer, 'audio/mpeg');
          durationSeconds = metadata.format.duration;
        } catch {
          console.warn('   ⚠️ Could not calculate audio duration');
        }
        const lrc = generateLrc(script, chunkDurations, language);

        // Multiple episodes per day get a -2, -3... suffix.
        const existing = await collections.podcastScripts
          .where('userId', '==', userId)
          .where('date', '==', todayDate)
          .get();
        const suffix = existing.size > 0 ? `-${existing.size + 1}` : '';
        const scriptFilePath = wikiPath(userId, 'podcastScripts', `${todayDate}${suffix}.md`);
        const audioFilePath = wikiPath(userId, 'podcastAudio', `${todayDate}${suffix}.mp3`);

        await storage.writeFile(scriptFilePath, `# ${title}\n\n${script}\n`);
        await storage.writeFile(audioFilePath, audioBuffer);

        const episode: Omit<PodcastScript, 'id'> = {
          userId,
          date: todayDate,
          title,
          scriptFilePath,
          audioFilePath,
          sourceWikiPages: pageDocs.map((p) => p.id),
          ...(durationSeconds !== undefined && { duration: durationSeconds }),
          lrc,
          status: 'published',
          createdAt: now,
        };
        await collections.podcastScripts.doc(randomUUID()).set(episode);
        generated++;
        console.log(`   🎉 Episode saved: ${audioFilePath}`);
      } catch (err) {
        console.error(`   ❌ Failed for user ${userId}:`, err instanceof Error ? err.message : err);
      }
    }

    console.log(`\n🎙️ podcastgen done — episodes generated: ${generated}`);
    await lease.release({ status: 'succeeded', itemsProcessed: generated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('❌ podcastgen job failed:', msg);
    await lease.release({ status: 'failed', itemsProcessed: generated, error: msg });
    process.exit(1);
  }
}

main().then(() => process.exit(0));
