import { Hono } from 'hono';
import { collections } from '../lib/firestore.js';
import { createStorage, wikiPath } from '@tldl/shared/storage';
import type { AppVariables } from '../lib/types.js';

const app = new Hono<{ Variables: AppVariables }>();

/**
 * GET /audio/:token/:file - stream episode MP3 from the wiki filesystem with
 * HTTP Range support (PDD §5.2). The wiki bucket is never public; the token
 * (same one used for the RSS feed URL) gates access.
 */
app.get('/:token/:file', async (c) => {
  const token = c.req.param('token');
  const file = c.req.param('file');

  const userDoc = await collections.users.doc(token).get();
  if (!userDoc.exists) {
    return c.json({ error: 'Not found' }, 404);
  }

  // Episode audio files are flat date-named MP3s; reject anything else.
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}(-[0-9]+)?\.mp3$/.test(file)) {
    return c.json({ error: 'Not found' }, 404);
  }

  const storage = createStorage();
  // token is the userId; serve only that user's episode audio.
  const relPath = wikiPath(token, 'podcastAudio', file);
  if (!(await storage.fileExists(relPath))) {
    return c.json({ error: 'Not found' }, 404);
  }

  const { size } = await storage.stat(relPath);
  c.header('Accept-Ranges', 'bytes');
  c.header('Content-Type', 'audio/mpeg');
  c.header('Cache-Control', 'private, max-age=3600');

  const rangeHeader = c.req.header('Range');
  if (rangeHeader) {
    const match = rangeHeader.match(/^bytes=(\d*)-(\d*)$/);
    if (!match || (match[1] === '' && match[2] === '')) {
      c.header('Content-Range', `bytes */${size}`);
      return c.body(null, 416);
    }
    let start: number;
    let end: number;
    if (match[1] === '') {
      // Suffix range: last N bytes
      const suffixLength = Math.min(parseInt(match[2], 10), size);
      start = size - suffixLength;
      end = size - 1;
    } else {
      start = parseInt(match[1], 10);
      end = match[2] === '' ? size - 1 : Math.min(parseInt(match[2], 10), size - 1);
    }
    if (start >= size || start > end) {
      c.header('Content-Range', `bytes */${size}`);
      return c.body(null, 416);
    }

    const chunk = await storage.readBytes(relPath, { start, end });
    c.header('Content-Range', `bytes ${start}-${end}/${size}`);
    c.header('Content-Length', String(chunk.length));
    return c.body(new Uint8Array(chunk), 206);
  }

  const buffer = await storage.readBytes(relPath);
  c.header('Content-Length', String(buffer.length));
  return c.body(new Uint8Array(buffer), 200);
});

export { app as audioRoutes };
