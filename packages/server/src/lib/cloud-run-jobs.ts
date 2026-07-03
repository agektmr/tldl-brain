import { google } from 'googleapis';
import type { JobType } from '@tldl/shared';
import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import { existsSync } from 'fs';

const JOB_NAMES: Record<JobType, string> = {
  summarizer: 'tldl-summarizer',
  podcaster: 'tldl-podcaster',
  wikifetch: 'tldl-brain-wikifetch',
  wikibuild: 'tldl-brain-wikibuild',
  podcastgen: 'tldl-brain-podcastgen',
};

const JOB_FILES: Record<JobType, string> = {
  summarizer: 'summarizer.js',
  podcaster: 'podcaster.js',
  wikifetch: 'wikifetch.js',
  wikibuild: 'wikibuild.js',
  podcastgen: 'podcastgen.js',
};

function runLocalJob(type: JobType, env: Record<string, string>): Promise<ExecuteJobResult> {
  const currentFilePath = fileURLToPath(import.meta.url);
  const serverDistLibDir = path.dirname(currentFilePath);
  const scriptPath = path.resolve(serverDistLibDir, '../../../jobs/dist', JOB_FILES[type]);

  if (!existsSync(scriptPath)) {
    throw new Error(`Local job script not found: ${scriptPath}`);
  }

  console.log(`[local] Spawning local job: ${scriptPath}`);
  const child = spawn('node', [scriptPath], {
    cwd: path.dirname(scriptPath),
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });

  child.stdout?.on('data', (data) => {
    console.log(`[job:${type}]`, data.toString().trim());
  });
  child.stderr?.on('data', (data) => {
    console.error(`[job:${type}]`, data.toString().trim());
  });

  child.on('error', (err) => {
    console.error(`[local] Failed to start job ${type}:`, err);
  });
  child.on('close', (code) => {
    if (code !== 0) {
      console.error(`[local] Job ${type} exited with code ${code}`);
    } else {
      console.log(`[local] Job ${type} completed successfully`);
    }
  });

  child.unref();
  return Promise.resolve({ executionName: `local-${type}-${Date.now()}` });
}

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

  const currentFilePath = fileURLToPath(import.meta.url);
  const serverDistLibDir = path.dirname(currentFilePath);
  const localScriptPath = path.resolve(serverDistLibDir, '../../../jobs/dist', JOB_FILES[type]);
  const hasLocalFallback = existsSync(localScriptPath);

  try {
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
  } catch (err) {
    if (hasLocalFallback) {
      console.warn(
        `Cloud Run dispatch failed for ${type}; falling back to local execution.`,
        err instanceof Error ? err.message : String(err),
      );
      return runLocalJob(type, env);
    }
    throw err;
  }
}
