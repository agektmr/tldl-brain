import { Storage } from '@google-cloud/storage';
import { GCS_BUCKET, GCS_SUMMARIES_BUCKET } from '@tldl/shared';
import * as fs from 'fs';
import * as path from 'path';

const isLocalRun = process.env.LOCAL_JOB_RUN === 'true';

const storage = new Storage({ projectId: process.env.GOOGLE_CLOUD_PROJECT || 'tldl-brain' });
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

  const file = bucket.file(filename);

  await file.save(audioBuffer, {
    contentType: 'audio/mpeg',
    metadata: {
      cacheControl: 'public, max-age=31536000',
    },
    resumable: false,
  });

  // Note: Public access is configured at bucket level via IAM
  // (Uniform bucket-level access is enabled)

  return `https://storage.googleapis.com/${GCS_BUCKET}/${filename}`;
}

export async function uploadSummary(
  gcsPath: string,
  markdown: string
): Promise<string> {
  if (isLocalRun) {
    const localPath = path.join('/tmp/tldl-brain-summaries', gcsPath);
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
  if (isLocalRun) {
    const localPath = path.join('/tmp/tldl-brain-summaries', gcsPath);
    return fs.readFileSync(localPath, 'utf-8');
  }

  const file = summariesBucket.file(gcsPath);
  const [content] = await file.download();
  return content.toString('utf-8');
}

export { bucket };

