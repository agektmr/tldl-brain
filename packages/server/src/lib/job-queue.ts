import { randomUUID } from 'crypto';
import { Timestamp } from '@google-cloud/firestore';
import type { JobRun, JobType } from '@tldl/shared';
import { collections, db } from './firestore.js';
import { executeJob } from './cloud-run-jobs.js';

export interface EnqueueResult {
  run: JobRun;
  started: boolean;
}

function toRun(data: FirebaseFirestore.DocumentData): JobRun {
  return {
    id: data.id,
    userId: data.userId,
    type: data.type,
    status: data.status,
    triggeredBy: data.triggeredBy,
    queuedAt: (data.queuedAt as Timestamp).toDate(),
    startedAt: data.startedAt ? (data.startedAt as Timestamp).toDate() : undefined,
    finishedAt: data.finishedAt ? (data.finishedAt as Timestamp).toDate() : undefined,
    cloudRunExecution: data.cloudRunExecution,
    error: data.error,
  };
}

/**
 * Atomically queue a manual job run. If no run is currently in flight for this user
 * (queued or running), the new row is marked 'running' so the caller can immediately
 * dispatch the Cloud Run job. Otherwise the row is queued and a background drain
 * step will dispatch it later.
 */
export async function enqueueOrStart(
  userId: string,
  type: JobType,
): Promise<EnqueueResult> {
  return db.runTransaction(async (tx) => {
    const inflight = await tx.get(
      collections.jobRuns
        .where('userId', '==', userId)
        .where('status', 'in', ['queued', 'running'])
        .limit(1),
    );
    const id = randomUUID();
    const now = new Date();
    const ref = collections.jobRuns.doc(id);
    if (!inflight.empty) {
      const data = {
        id, userId, type,
        status: 'queued' as const,
        triggeredBy: 'manual' as const,
        queuedAt: now,
      };
      tx.create(ref, data);
      return { run: { ...data }, started: false };
    }
    const data = {
      id, userId, type,
      status: 'running' as const,
      triggeredBy: 'manual' as const,
      queuedAt: now,
      startedAt: now,
    };
    tx.create(ref, data);
    return { run: { ...data }, started: true };
  });
}

/**
 * Mark a freshly-started run as failed if Cloud Run rejects the request. Used as a
 * compensating action by the API endpoint when executeJob throws.
 */
export async function markStartFailed(runId: string, message: string): Promise<void> {
  await collections.jobRuns.doc(runId).update({
    status: 'failed',
    finishedAt: new Date(),
    error: message,
  });
}

export async function recordExecutionName(runId: string, executionName: string): Promise<void> {
  if (!executionName) return;
  await collections.jobRuns.doc(runId).update({ cloudRunExecution: executionName });
}

export async function getStatusForUser(userId: string): Promise<{
  active: JobRun | null;
  queued: JobRun[];
}> {
  const snapshot = await collections.jobRuns
    .where('userId', '==', userId)
    .where('status', 'in', ['queued', 'running'])
    .orderBy('queuedAt', 'asc')
    .get();
  const runs = snapshot.docs.map((d) => toRun(d.data()));
  const active = runs.find((r) => r.status === 'running') ?? null;
  const queued = runs.filter((r) => r.status === 'queued');
  return { active, queued };
}

export { executeJob };
