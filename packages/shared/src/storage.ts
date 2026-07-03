/**
 * Unified wiki file storage (PDD §2).
 *
 * Works transparently over a local directory (development) or a GCS FUSE
 * mount (Cloud Run) — both are POSIX filesystems, selected by WIKI_STORAGE_TYPE.
 * All wiki file I/O must go through this interface; no direct fs.* calls in
 * business logic.
 *
 * Exported via the `@tldl/shared/storage` subpath (not the main barrel) so
 * browser consumers of `@tldl/shared` never pull in node:fs.
 */
import { promises as fs } from 'node:fs';
import * as path from 'node:path';

export interface WikiFileStat {
  size: number;
  mtime: Date;
}

export interface WikiStorage {
  /** Base directory backing this storage. */
  readonly basePath: string;
  readFile(relPath: string): Promise<string>;
  /** Read raw bytes; `range` is inclusive byte offsets (for HTTP Range). */
  readBytes(relPath: string, range?: { start: number; end: number }): Promise<Buffer>;
  writeFile(relPath: string, content: string | Uint8Array): Promise<void>;
  appendFile(relPath: string, content: string): Promise<void>;
  fileExists(relPath: string): Promise<boolean>;
  /** List file names (not paths) directly under `relDir`, optionally filtered. */
  listFiles(relDir: string, pattern?: RegExp): Promise<string[]>;
  mkdirp(relDir: string): Promise<void>;
  stat(relPath: string): Promise<WikiFileStat>;
}

export class LocalStorageAdapter implements WikiStorage {
  readonly basePath: string;

  constructor(basePath: string) {
    this.basePath = path.resolve(basePath);
  }

  /** Resolve and confine a wiki-relative path to basePath. */
  private abs(relPath: string): string {
    const resolved = path.resolve(this.basePath, relPath);
    if (resolved !== this.basePath && !resolved.startsWith(this.basePath + path.sep)) {
      throw new Error(`Path escapes wiki root: ${relPath}`);
    }
    return resolved;
  }

  async readFile(relPath: string): Promise<string> {
    return fs.readFile(this.abs(relPath), 'utf-8');
  }

  async readBytes(relPath: string, range?: { start: number; end: number }): Promise<Buffer> {
    const absPath = this.abs(relPath);
    if (!range) {
      return fs.readFile(absPath);
    }
    const length = range.end - range.start + 1;
    const fh = await fs.open(absPath, 'r');
    try {
      const buffer = Buffer.alloc(length);
      const { bytesRead } = await fh.read(buffer, 0, length, range.start);
      return bytesRead === length ? buffer : buffer.subarray(0, bytesRead);
    } finally {
      await fh.close();
    }
  }

  async writeFile(relPath: string, content: string | Uint8Array): Promise<void> {
    const absPath = this.abs(relPath);
    await fs.mkdir(path.dirname(absPath), { recursive: true });
    await fs.writeFile(absPath, content);
  }

  async appendFile(relPath: string, content: string): Promise<void> {
    const absPath = this.abs(relPath);
    await fs.mkdir(path.dirname(absPath), { recursive: true });
    await fs.appendFile(absPath, content, 'utf-8');
  }

  async fileExists(relPath: string): Promise<boolean> {
    try {
      await fs.access(this.abs(relPath));
      return true;
    } catch {
      return false;
    }
  }

  async listFiles(relDir: string, pattern?: RegExp): Promise<string[]> {
    let entries;
    try {
      entries = await fs.readdir(this.abs(relDir), { withFileTypes: true });
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw err;
    }
    return entries
      .filter((e) => e.isFile())
      .map((e) => e.name)
      .filter((name) => !pattern || pattern.test(name))
      .sort();
  }

  async mkdirp(relDir: string): Promise<void> {
    await fs.mkdir(this.abs(relDir), { recursive: true });
  }

  async stat(relPath: string): Promise<WikiFileStat> {
    const s = await fs.stat(this.abs(relPath));
    return { size: s.size, mtime: s.mtime };
  }
}

/**
 * Create the wiki storage backend from environment configuration.
 *
 * - `WIKI_STORAGE_TYPE`: `local` (default) or `gcs_fuse` — both are POSIX
 *   filesystems, so both use LocalStorageAdapter. A GCS SDK adapter could be
 *   added later without changing business logic.
 * - `WIKI_PATH`: base directory. Defaults to the git-ignored `./wiki-dev`
 *   sandbox so a buggy dev run can never corrupt the live wiki.
 */
export function createStorage(): WikiStorage {
  const type = process.env.WIKI_STORAGE_TYPE || 'local';
  const basePath = process.env.WIKI_PATH || './wiki-dev';

  if (type === 'gcs_fuse' || type === 'local') {
    return new LocalStorageAdapter(basePath);
  }

  throw new Error(`Unknown WIKI_STORAGE_TYPE: ${type}`);
}

/** Wiki directory layout (PDD §6), relative to a user's knowledge base root. */
export const WIKI_DIRS = {
  raw: 'raw/articles',
  entity: 'entities',
  concept: 'concepts',
  comparison: 'comparisons',
  query: 'queries',
  podcastScripts: 'podcast/scripts',
  podcastAudio: 'podcast/audio',
} as const;

/**
 * Build a wiki-relative path scoped to a single user's knowledge base.
 * Every user's wiki lives under `{userId}/` so users are fully isolated;
 * only the shared rulebook (`SCHEMA.md`) sits at the storage root.
 *
 *   wikiPath('u1', 'entity', 'openai.md') -> 'u1/entities/openai.md'
 *   wikiPath('u1', 'podcastAudio')        -> 'u1/podcast/audio'
 */
export function wikiPath(userId: string, sub: keyof typeof WIKI_DIRS, file?: string): string {
  const base = process.env.WIKI_FLAT_STRUCTURE === 'true'
    ? WIKI_DIRS[sub]
    : `${userId}/${WIKI_DIRS[sub]}`;
  return file ? `${base}/${file}` : base;
}

/** Per-user wiki root file (e.g. index.md, log.md). */
export function wikiUserFile(userId: string, file: string): string {
  return process.env.WIKI_FLAT_STRUCTURE === 'true'
    ? file
    : `${userId}/${file}`;
}
