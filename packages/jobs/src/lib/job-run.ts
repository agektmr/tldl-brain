import { google } from 'googleapis';
import type { JobType } from '@tldl/shared';
import { collections, db } from './firestore.js';

const JOB_NAMES: Record<JobType, string> = {
  summarizer: 'tldl-summarizer',
  podcaster: 'tldl-podcaster',
  wikifetch: 'tldl-brain-wikifetch',
  wikibuild: 'tldl-brain-wikibuild',
  podcastgen: 'tldl-brain-podcastgen',
};

async function executeJob(type: JobType, env: Record<string, string>): Promise<string> {
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    console.log(`[dev] would trigger Cloud Run job ${JOB_NAMES[type]} with env`, env);
    return 'dev-no-op';
  }
  const project = process.env.GOOGLE_CLOUD_PROJECT;
  if (!project) throw new Error('GOOGLE_CLOUD_PROJECT must be set to trigger Cloud Run jobs');
  const region = process.env.GCP_REGION ?? 'us-central1';

  const auth = new google.auth.GoogleAuth({
    scopes: ['https://www.googleapis.com/auth/cloud-platform'],
  });
  const run = google.run({ version: 'v2', auth });
  const name = `projects/${project}/locations/${region}/jobs/${JOB_NAMES[type]}`;
  const res = await run.projects.locations.jobs.run({
    name,
    requestBody: {
      overrides: {
        containerOverrides: [{
          env: Object.entries(env).map(([k, v]) => ({ name: k, value: v })),
        }],
      },
    },
  });
  return res.data.name ?? '';
}

/**
 * Atomically claim the next queued run for the given user (any job type) and dispatch it.
 * Single-in-flight invariant is enforced by transactional read+write.
 */
async function drainNext(userId: string): Promise<void> {
  const next = await db.runTransaction(async (tx) => {
    const inflight = await tx.get(
      collections.jobRuns
        .where('userId', '==', userId)
        .where('status', '==', 'running')
        .limit(1),
    );
    if (!inflight.empty) return null; // someone else is already running

    const queuedSnap = await tx.get(
      collections.jobRuns
        .where('userId', '==', userId)
        .where('status', '==', 'queued')
        .orderBy('queuedAt', 'asc')
        .limit(1),
    );
    if (queuedSnap.empty) return null;

    const doc = queuedSnap.docs[0];
    const now = new Date();
    tx.update(doc.ref, { status: 'running', startedAt: now });
    return { id: doc.id, type: doc.data().type as JobType };
  });

  if (!next) return;
  try {
    const executionName = await executeJob(next.type, {
      FORCE_USER_ID: userId,
      JOB_RUN_ID: next.id,
    });
    if (executionName) {
      await collections.jobRuns.doc(next.id).update({ cloudRunExecution: executionName });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`Failed to dispatch queued ${next.type} run ${next.id}:`, err);
    await collections.jobRuns.doc(next.id).update({
      status: 'failed',
      finishedAt: new Date(),
      error: msg,
    });
    // Try the next one in line.
    await drainNext(userId);
  }
}

/**
 * Wrap a job's main() so the lifecycle of its job_runs row is updated.
 * No-ops when JOB_RUN_ID is absent (cron path), preserving legacy behavior.
 */
export async function withJobRun(fn: () => Promise<void>): Promise<void> {
  const runId = process.env.JOB_RUN_ID;
  if (!runId) {
    await fn();
    return;
  }

  const ref = collections.jobRuns.doc(runId);
  const snap = await ref.get();
  if (!snap.exists) {
    console.warn(`JOB_RUN_ID ${runId} not found in job_runs; running anyway`);
    await fn();
    return;
  }
  const userId = snap.data()!.userId as string;

  // Mark started (idempotent if API already set startedAt).
  await ref.update({ status: 'running', startedAt: snap.data()!.startedAt ?? new Date() });

  try {
    await fn();
    await ref.update({ status: 'succeeded', finishedAt: new Date() });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await ref.update({ status: 'failed', finishedAt: new Date(), error: msg });
    throw err;
  } finally {
    try {
      await drainNext(userId);
    } catch (err) {
      console.error('drainNext failed:', err);
    }
  }
}
