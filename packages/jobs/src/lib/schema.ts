/**
 * SCHEMA.md handling: the repo copy (packages/jobs/assets/SCHEMA.md) is the
 * source of truth; jobs sync it to /wiki/SCHEMA.md at startup when the repo
 * copy carries a newer schema_version, and embed it in wiki prompts.
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as path from 'node:path';
import type { WikiStorage } from '@tldl/shared/storage';

const SCHEMA_ASSET = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../assets/SCHEMA.md'
);

function schemaVersion(content: string): number {
  const match = content.match(/^schema_version:\s*(\d+)/m);
  return match ? parseInt(match[1], 10) : 0;
}

/** Load the repo SCHEMA.md and sync it into the wiki if newer. Returns its content. */
export async function loadAndSyncSchema(storage: WikiStorage): Promise<string> {
  const repoCopy = await readFile(SCHEMA_ASSET, 'utf-8');

  let wikiVersion = -1;
  if (await storage.fileExists('SCHEMA.md')) {
    wikiVersion = schemaVersion(await storage.readFile('SCHEMA.md'));
  }
  if (schemaVersion(repoCopy) > wikiVersion) {
    await storage.writeFile('SCHEMA.md', repoCopy);
    console.log(`📐 Synced SCHEMA.md (version ${schemaVersion(repoCopy)}) to wiki`);
  }
  return repoCopy;
}
