import { readFileSync, existsSync } from 'fs';
import { join, resolve } from 'path';
import os from 'os';

/** Base path for the user's hermes-data knowledge base. */
export const HERMES_DATA_PATH = resolve(
  process.env.HERMES_DATA_PATH ?? join(os.homedir(), 'Documents', 'hermes-data')
);

/**
 * Load a file from ~/Documents/hermes-data/ by relative path.
 * Returns an empty string if the path or file doesn't exist (e.g. Cloud Run).
 */
export function loadHermesFile(relativePath: string): string {
  const fullPath = join(HERMES_DATA_PATH, relativePath);
  if (!existsSync(fullPath)) return '';
  return readFileSync(fullPath, 'utf-8');
}
