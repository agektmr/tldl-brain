import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { LocalStorageAdapter } from './storage.js';

describe('LocalStorageAdapter', () => {
  let dir: string;
  let storage: LocalStorageAdapter;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'wiki-test-'));
    storage = new LocalStorageAdapter(dir);
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('writes and reads files, creating directories as needed', async () => {
    await storage.writeFile('entities/openai.md', '# OpenAI');
    expect(await storage.readFile('entities/openai.md')).toBe('# OpenAI');
    expect(await storage.fileExists('entities/openai.md')).toBe(true);
    expect(await storage.fileExists('entities/missing.md')).toBe(false);
  });

  it('appends to files', async () => {
    await storage.appendFile('log.md', 'line 1\n');
    await storage.appendFile('log.md', 'line 2\n');
    expect(await storage.readFile('log.md')).toBe('line 1\nline 2\n');
  });

  it('lists files with optional pattern', async () => {
    await storage.writeFile('concepts/a.md', 'a');
    await storage.writeFile('concepts/b.md', 'b');
    await storage.writeFile('concepts/notes.txt', 'n');
    expect(await storage.listFiles('concepts')).toEqual(['a.md', 'b.md', 'notes.txt']);
    expect(await storage.listFiles('concepts', /\.md$/)).toEqual(['a.md', 'b.md']);
    expect(await storage.listFiles('does-not-exist')).toEqual([]);
  });

  it('reads byte ranges (HTTP Range semantics, inclusive)', async () => {
    await storage.writeFile('podcast/audio/x.mp3', Buffer.from('0123456789'));
    const full = await storage.readBytes('podcast/audio/x.mp3');
    expect(full.toString()).toBe('0123456789');
    const range = await storage.readBytes('podcast/audio/x.mp3', { start: 2, end: 5 });
    expect(range.toString()).toBe('2345');
    const tail = await storage.readBytes('podcast/audio/x.mp3', { start: 8, end: 9 });
    expect(tail.toString()).toBe('89');
  });

  it('stats files', async () => {
    await storage.writeFile('index.md', 'hello');
    const stat = await storage.stat('index.md');
    expect(stat.size).toBe(5);
    expect(stat.mtime).toBeInstanceOf(Date);
  });

  it('rejects paths escaping the wiki root', async () => {
    await expect(storage.readFile('../outside.md')).rejects.toThrow(/escapes wiki root/);
    await expect(storage.writeFile('a/../../outside.md', 'x')).rejects.toThrow(/escapes wiki root/);
  });
});
