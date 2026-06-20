import { Hono } from 'hono';
import type { JobType } from '@tldl/shared';
import { authMiddleware } from '../lib/auth.js';
import {
  enqueueOrStart,
  executeJob,
  getStatusForUser,
  markStartFailed,
  recordExecutionName,
} from '../lib/job-queue.js';
import type { AppVariables } from '../lib/types.js';

const app = new Hono<{ Variables: AppVariables }>();

app.use('*', authMiddleware);

const VALID_TYPES: ReadonlySet<JobType> = new Set(['summarizer', 'podcaster']);

// POST /api/jobs/run  body: { type: 'summarizer' | 'podcaster' }
app.post('/run', async (c) => {
  const userId = c.get('userId');
  let body: { type?: string };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }
  const type = body.type as JobType | undefined;
  if (!type || !VALID_TYPES.has(type)) {
    return c.json({ error: 'Invalid job type' }, 400);
  }

  const { run, started } = await enqueueOrStart(userId, type);

  if (started) {
    try {
      const { executionName } = await executeJob(type, {
        FORCE_USER_ID: userId,
        JOB_RUN_ID: run.id,
      });
      if (executionName) {
        await recordExecutionName(run.id, executionName);
        run.cloudRunExecution = executionName;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`Failed to dispatch ${type} for run ${run.id}:`, err);
      await markStartFailed(run.id, msg);
      return c.json({ error: 'Failed to dispatch job', detail: msg }, 502);
    }
  }

  return c.json({ run }, 202);
});

// GET /api/jobs/status — current user's active + queued runs
app.get('/status', async (c) => {
  const userId = c.get('userId');
  const status = await getStatusForUser(userId);
  return c.json(status);
});

export { app as jobsRoutes };
