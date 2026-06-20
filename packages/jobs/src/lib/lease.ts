/**
 * Job concurrency lease (PDD §4.4).
 *
 * GCS FUSE has no file locking, so same-job overlap is prevented in
 * Firestore: a transaction on /job_locks/{jobType} grants the lease only if
 * no unexpired lease exists. Overlapping runs are recorded in /job_runs as
 * "skipped" and exit immediately.
 */
import { randomUUID } from 'crypto';
import { collections, db } from './firestore.js';
import type { JobType } from '@tldl/shared';

const jobLocks = db.collection('job_locks');

export interface Lease {
  runId: string;
  /** Mark the run finished and release the lock. */
  release(outcome: { status: 'succeeded' | 'failed'; itemsProcessed?: number; error?: string }): Promise<void>;
}

/**
 * Try to acquire the lease for `jobType`. Returns null (after logging a
 * "skipped" job_runs row) when another run holds an unexpired lease.
 */
export async function acquireLease(jobType: JobType, ttlMinutes: number): Promise<Lease | null> {
  const runId = randomUUID();
  const now = new Date();
  const lockRef = jobLocks.doc(jobType);

  const acquired = await db.runTransaction(async (tx) => {
    const lock = await tx.get(lockRef);
    if (lock.exists) {
      const expiresAt = lock.data()!.expiresAt;
      const expiry = expiresAt instanceof Date ? expiresAt : expiresAt.toDate();
      if (expiry > now) return false;
    }
    tx.set(lockRef, {
      runId,
      acquiredAt: now,
      expiresAt: new Date(now.getTime() + ttlMinutes * 60_000),
    });
    return true;
  });

  if (!acquired) {
    console.log(`⏭️ ${jobType}: lease held by another run — skipping`);
    await collections.jobRuns.doc(runId).set({
      userId: 'system',
      type: jobType,
      status: 'skipped',
      triggeredBy: 'cron',
      queuedAt: now,
      startedAt: now,
      finishedAt: now,
    });
    return null;
  }

  await collections.jobRuns.doc(runId).set({
    userId: 'system',
    type: jobType,
    status: 'running',
    triggeredBy: 'cron',
    queuedAt: now,
    startedAt: now,
  });

  return {
    runId,
    async release(outcome) {
      await collections.jobRuns.doc(runId).update({
        status: outcome.status,
        finishedAt: new Date(),
        ...(outcome.itemsProcessed !== undefined && { itemsProcessed: outcome.itemsProcessed }),
        ...(outcome.error && { error: outcome.error }),
      });
      // Only the lease holder may release the lock.
      await db.runTransaction(async (tx) => {
        const lock = await tx.get(lockRef);
        if (lock.exists && lock.data()!.runId === runId) {
          tx.delete(lockRef);
        }
      });
    },
  };
}
