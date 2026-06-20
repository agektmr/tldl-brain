import { Storage } from '@google-cloud/storage';
import { GCS_BUCKET, GCS_SUMMARIES_BUCKET } from '@tldl/shared';
import * as fs from 'fs';
import * as path from 'path';

const isEmulator = !!process.env.FIRESTORE_EMULATOR_HOST;

const storage = new Storage();
const bucket = storage.bucket(GCS_BUCKET);
const summariesBucket = storage.bucket(GCS_SUMMARIES_BUCKET);

export async function uploadAudio(
  userId: string,
  date: string,
  audioBuffer: Buffer
): Promise<string> {
  // Include timestamp to allow multiple podcasts per day
  const timestamp = new Date().toISOString().replace(/[:.]/g, '').slice(11, 17); // HHMMSS
  const filename = `podcasts/${userId}/${date}-${timestamp}.mp3`;

  if (isEmulator) {
    // Local mode: save to /tmp instead of GCS
    const localPath = path.join('/tmp/tldl-podcasts', filename);
    const dir = path.dirname(localPath);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(localPath, audioBuffer);
    console.log(`   📁 [LOCAL] Saved to ${localPath}`);
    return `file://${localPath}`;
  }

  // Production: upload to GCS
  const file = bucket.file(filename);

  await file.save(audioBuffer, {
    contentType: 'audio/mpeg',
    metadata: {
      cacheControl: 'public, max-age=31536000',
    },
  });

  // Note: Public access is configured at bucket level via IAM
  // (Uniform bucket-level access is enabled)

  return `https://storage.googleapis.com/${GCS_BUCKET}/${filename}`;
}

export async function uploadSummary(
  gcsPath: string,
  markdown: string
): Promise<string> {
  if (isEmulator) {
    const localPath = path.join('/tmp/tldl-summaries', gcsPath);
    const dir = path.dirname(localPath);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(localPath, markdown, 'utf-8');
    console.log(`   📁 [LOCAL] Saved summary to ${localPath}`);
    return `file://${localPath}`;
  }

  const file = summariesBucket.file(gcsPath);
  await file.save(markdown, {
    contentType: 'text/markdown; charset=utf-8',
    metadata: {
      cacheControl: 'public, max-age=31536000',
    },
  });

  return `https://storage.googleapis.com/${GCS_SUMMARIES_BUCKET}/${gcsPath}`;
}

export async function fetchSummary(gcsPath: string): Promise<string> {
  if (isEmulator) {
    const localPath = path.join('/tmp/tldl-summaries', gcsPath);
    return fs.readFileSync(localPath, 'utf-8');
  }

  const file = summariesBucket.file(gcsPath);
  const [content] = await file.download();
  return content.toString('utf-8');
}

export { bucket };

