/**
 * Cleanup Job: Delete old podcast episodes
 *
 * Deletes daily digests and associated audio files older than 30 days.
 */

import './lib/env.js';
import { collections } from './lib/firestore.js';
import { bucket } from './lib/storage.js';

async function main() {
  console.log('🧹 Starting cleanup job...');
  const startTime = Date.now();

  // Calculate the cutoff date (30 days ago)
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - 30);
  console.log(`📅 Cutoff date: ${cutoffDate.toISOString()}`);

  try {
    // 1. Query Firestore for daily_digests older than 30 days
    const oldDigestsSnapshot = await collections.dailyDigests
      .where('createdAt', '<', cutoffDate)
      .get();

    console.log(`🔍 Found ${oldDigestsSnapshot.size} old digests to delete`);

    if (oldDigestsSnapshot.empty) {
      console.log('✅ No old digests found. Cleanup complete.');
      return;
    }

    let successCount = 0;
    let errorCount = 0;

    for (const doc of oldDigestsSnapshot.docs) {
      const digest = doc.data();
      const digestId = doc.id;
      const audioGcsPath = digest.audioGcsPath;

      console.log(`\n🗑️ Deleting digest: ${digestId}`);

      try {
        // 2. Delete the corresponding audio file from GCS
        if (audioGcsPath) {
          const file = bucket.file(audioGcsPath);
          const [exists] = await file.exists();
          if (exists) {
            await file.delete();
            console.log(`   ✅ Deleted audio file: ${audioGcsPath}`);
          } else {
            console.log(`   ⚠️ Audio file not found: ${audioGcsPath}`);
          }
        }

        // 3. Delete the daily_digest record from Firestore
        await doc.ref.delete();
        console.log('   ✅ Deleted Firestore record');

        successCount++;
      } catch (error) {
        console.error(`   ❌ Error deleting digest ${digestId}:`, error);
        errorCount++;
      }
    }

    const duration = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log(`\n📊 Summary:`);
    console.log(`   ✅ Deleted: ${successCount}`);
    console.log(`   ❌ Errors: ${errorCount}`);
    console.log(`   ⏱️  Duration: ${duration}s`);

  } catch (error) {
    console.error('❌ Cleanup job failed:', error);
    process.exit(1);
  }

  console.log('✅ Cleanup job complete');
}

main();
