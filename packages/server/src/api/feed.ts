import { Hono } from 'hono';
import { collections } from '../lib/firestore.js';
import { PODCAST_TITLE, PODCAST_AUTHOR, PODCAST_DESCRIPTION, buildTranscriptSlugMap } from '@tldl/shared';
import type { DailyDigest, PodcastScript } from '@tldl/shared';
import type { AppVariables } from '../lib/types.js';
import { formatDate as formatDateBase } from '../lib/html-utils.js';
import * as path from 'node:path';

const app = new Hono<{ Variables: AppVariables }>();

// GET /feed/:userId.xml - RSS feed
app.get('/:token', async (c) => {
  // Extract token and strip .xml extension
  const rawToken = c.req.param('token');
  const userId = rawToken.endsWith('.xml') ? rawToken.slice(0, -4) : rawToken;

  if (!userId) {
    return c.json({ error: 'Missing userId in URL' }, 400);
  }

  // Look up user by userId
  const userDoc = await collections.users.doc(userId).get();

  if (!userDoc.exists) {
    return c.json({ error: 'User not found' }, 404);
  }

  // Brain episodes (podcast_scripts) + legacy digests, newest first
  const [episodesSnapshot, digestsSnapshot] = await Promise.all([
    collections.podcastScripts
      .where('userId', '==', userId)
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get(),
    collections.dailyDigests
      .where('userId', '==', userId)
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get(),
  ]);

  const episodes = episodesSnapshot.docs.map(doc => ({
    id: doc.id,
    ...doc.data(),
  })) as PodcastScript[];

  const digests = digestsSnapshot.docs.map(doc => ({
    id: doc.id,
    ...doc.data(),
  })) as DailyDigest[];

  // Build RSS XML
  const baseUrl = getBaseUrl(c);
  const feedUrl = `${baseUrl}/feed/${userId}.xml`;

  const slugMap = buildTranscriptSlugMap(digests);

  const toDate = (v: unknown): Date =>
    v instanceof Date ? v : (v as { toDate(): Date }).toDate();

  // Brain episodes: audio is streamed through the server (the wiki bucket is
  // never public), enclosure URL = /audio/:token/:file (PDD §5.2).
  const brainItems = episodes.map(episode => {
    const audioFile = path.basename(episode.audioFilePath);
    const audioUrl = `${baseUrl}/audio/${userId}/${audioFile}`;
    const description = `What your wiki learned on ${formatDate(episode.date)}.\n\nBrowse the wiki: ${baseUrl}/wiki`;
    return {
      createdAt: toDate(episode.createdAt),
      xml: `<item>
<title>${escapeXml(`${episode.title} - ${formatDate(episode.date)}`)}</title>
<description><![CDATA[${description}]]></description>
<pubDate>${toDate(episode.createdAt).toUTCString()}</pubDate>
<guid isPermaLink="false">${episode.id}</guid>
<link>${baseUrl}/wiki</link>
<enclosure url="${audioUrl}" type="audio/mpeg" />
<itunes:duration>${Math.round(episode.duration || 300)}</itunes:duration>
<itunes:summary>${escapeXml(description.substring(0, 4000))}</itunes:summary>
</item>`,
    };
  });

  const legacyItems = digests.map(digest => {
    const slug = slugMap.get(digest.id) || digest.date;
    const transcriptUrl = `${baseUrl}/transcript/${slug}`;
    const description = `Your personalized digest for ${formatDate(digest.date)}.\n\nRead the full transcript: ${transcriptUrl}`;
    const showNotesHtml = `<p>Your personalized digest for ${formatDate(digest.date)}.</p><p>Read the full transcript and summaries: <a href="${escapeXml(transcriptUrl)}">View transcript</a></p>`;

    return {
      createdAt: toDate(digest.createdAt),
      xml: `<item>
<title>${escapeXml(digest.title ? `${digest.title} - ${formatDate(digest.date)}` : `${PODCAST_TITLE} - ${formatDate(digest.date)}`)}</title>
<description><![CDATA[${description}]]></description>
<content:encoded><![CDATA[${showNotesHtml}]]></content:encoded>
<pubDate>${toDate(digest.createdAt).toUTCString()}</pubDate>
<guid isPermaLink="false">${digest.id}</guid>
<link>${transcriptUrl}</link>
<enclosure url="${digest.audioUrl}" type="audio/mpeg" />
<itunes:duration>${Math.round(digest.duration || 300)}</itunes:duration>
<itunes:summary>${escapeXml(description.substring(0, 4000))}</itunes:summary>
</item>`,
    };
  });

  const items = [...brainItems, ...legacyItems]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, 50)
    .map(item => item.xml)
    .join('\n');

  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"
  xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"
  xmlns:atom="http://www.w3.org/2005/Atom"
  xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>${escapeXml(PODCAST_TITLE)}</title>
    <link>${baseUrl}/dashboard</link>
    <description>${escapeXml(PODCAST_DESCRIPTION)}</description>
    <language>en-us</language>
    <itunes:author>${escapeXml(PODCAST_AUTHOR)}</itunes:author>
    <itunes:explicit>no</itunes:explicit>
    <itunes:category text="News" />
    <itunes:image href="${baseUrl}/podcast-logo.png" />
    <image>
      <url>${baseUrl}/podcast-logo.png</url>
      <title>${escapeXml(PODCAST_TITLE)}</title>
      <link>${baseUrl}/dashboard</link>
    </image>
    <atom:link href="${feedUrl}" rel="self" type="application/rss+xml" />
    ${items}
  </channel>
</rss>`;

  c.header('Content-Type', 'application/rss+xml; charset=utf-8');
  return c.body(rss);
});

function getBaseUrl(c: any): string {
  const host = c.req.header('Host') || '';
  const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1');
  const protocol = c.req.header('X-Forwarded-Proto') || (isLocal ? 'http' : 'https');
  return `${protocol}://${host}`;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatDate(dateStr: string): string {
  return formatDateBase(dateStr, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });
}

export { app as feedRoutes };
