import { collections } from './packages/jobs/dist/lib/firestore.js';
import { Storage } from '@google-cloud/storage';
import { GCS_BUCKET } from '@tldl/shared';
import fs from 'fs';

const uid = '7e8d7b3c-f681-402e-80f7-d50e357e28de';

// Find today's digest
const snap = await collections.dailyDigests
  .where('userId', '==', uid)
  .where('date', '==', '2026-07-01')
  .orderBy('createdAt', 'desc')
  .limit(1)
  .get();

if (snap.empty) { console.log('No digest for 2026-07-01'); process.exit(1); }
const doc = snap.docs[0];
const data = doc.data();
console.log('Fixing digest:', doc.id);

// Upload to GCS using same logic as uploadAudio
const localPath = '/tmp/tldl-podcasts/' + uid + '_2026-07-01.mp3';
if (!fs.existsSync(localPath)) { console.log('Missing:', localPath); process.exit(1); }

const audioBuffer = fs.readFileSync(localPath);
const timestamp = new Date().toISOString().replace(/[:.]/g, '').slice(11, 17);
const filename = `podcasts/${uid}/2026-07-01-${timestamp}.mp3`;

console.log('Uploading to GCS:', filename);
const storage = new Storage({ projectId: process.env.GOOGLE_CLOUD_PROJECT || 'tldl-brain' });
const bucket = storage.bucket(GCS_BUCKET);
const file = bucket.file(filename);

await file.save(audioBuffer, {
  contentType: 'audio/mpeg',
  metadata: { cacheControl: 'public, max-age=31536000' },
  resumable: false,
});

const audioUrl = `https://storage.googleapis.com/${GCS_BUCKET}/${filename}`;
console.log('New audioUrl:', audioUrl);

// Update Firestore
await collections.dailyDigests.doc(doc.id).update({
  audioUrl,
  audioGcsPath: filename,
});
console.log('✅ Updated Firestore with audioUrl and audioGcsPath');
