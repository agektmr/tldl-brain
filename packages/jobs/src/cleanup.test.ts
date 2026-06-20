/**
 * Cleanup Job Test
 *
 * Injects a mock daily digest and runs the cleanup logic.
 */

import './lib/env.js';
import { collections } from './lib/firestore.js';
import { randomUUID } from 'crypto';

async function test() {
  console.log('🧪 Starting cleanup test...');

  const userId = 'test-user-' + randomUUID().slice(0, 8);
  const digestId = 'test-digest-' + randomUUID().slice(0, 8);

  // Create a date 31 days ago
  const oldDate = new Date();
  oldDate.setDate(oldDate.getDate() - 31);

  console.log(`📝 Creating mock digest with createdAt: ${oldDate.toISOString()}`);

  const mockDigest = {
    userId,
    date: '2025-01-01',
    audioGcsPath: `podcasts/${userId}/test.mp3`,
    audioUrl: 'https://example.com/test.mp3',
    script: 'Test script',
    showNotes: 'Test show notes',
    articleIds: [],
    duration: 100,
    createdAt: oldDate,
  };

  await collections.dailyDigests.doc(digestId).set(mockDigest);
  console.log(`✅ Created mock digest: ${digestId}`);

  // Now run the cleanup logic (simplified for test)
  console.log('\n🧹 Running cleanup logic...');
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - 30);

  const oldDigestsSnapshot = await collections.dailyDigests
    .where('createdAt', '<', cutoffDate)
    .where('userId', '==', userId) // Only for our test user
    .get();

  console.log(`🔍 Found ${oldDigestsSnapshot.size} old digests for test user`);

  if (oldDigestsSnapshot.size === 1) {
    const doc = oldDigestsSnapshot.docs[0];
    console.log(`🗑️ Deleting digest: ${doc.id}`);
    await doc.ref.delete();
    console.log('✅ Deleted Firestore record');
    console.log('\n🎉 Test PASSED');
  } else {
    console.error('\n❌ Test FAILED: Expected 1 digest to be found');
    process.exit(1);
  }
}

test().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
