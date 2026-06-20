import { google } from 'googleapis';
import type { JobType } from '@tldl/shared';

const JOB_NAMES: Record<JobType, string> = {
  summarizer: 'tldl-summarizer',
  podcaster: 'tldl-podcaster',
  wikifetch: 'tldl-brain-wikifetch',
  wikibuild: 'tldl-brain-wikibuild',
  podcastgen: 'tldl-brain-podcastgen',
};

export interface ExecuteJobResult {
  executionName: string;
}

export async function executeJob(
  type: JobType,
  env: Record<string, string>,
): Promise<ExecuteJobResult> {
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    console.log(`[dev] would trigger Cloud Run job ${JOB_NAMES[type]} with env`, env);
    return { executionName: 'dev-no-op' };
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
  return { executionName: res.data.name ?? '' };
}
