import { XMLParser } from 'fast-xml-parser';

/**
 * Parsed RSS/Atom feed result.
 */
export interface ParsedFeed {
  title: string;
  entries: ParsedFeedEntry[];
}

export interface ParsedFeedEntry {
  title: string;
  url: string;
  publishedAt: Date;
  author?: string;
  summary?: string;
}

/**
 * Fetches and parses an RSS or Atom feed from a URL.
 * Supports both RSS 2.0 and Atom formats.
 *
 * @throws Error if the URL is unreachable or the content is not a valid feed.
 */
export async function fetchAndParseFeed(feedUrl: string): Promise<ParsedFeed> {
  const response = await fetch(feedUrl, {
    headers: {
      'User-Agent': 'TLDL/1.0 (RSS Feed Reader)',
      'Accept': 'application/rss+xml, application/atom+xml, application/xml, text/xml',
    },
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch feed: HTTP ${response.status}`);
  }

  const xml = await response.text();

  if (!xml.trim()) {
    throw new Error('Empty response from feed URL');
  }

  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    trimValues: true,
    isArray: (name: string) => {
      // Always treat these as arrays, even if there's only one
      return ['item', 'entry'].includes(name);
    },
  });

  const parsed = parser.parse(xml);

  // Try RSS 2.0 format
  if (parsed.rss?.channel) {
    return parseRss2(parsed.rss.channel);
  }

  // Try Atom format
  if (parsed.feed) {
    return parseAtom(parsed.feed);
  }

  // Try RSS 1.0 (RDF) format
  if (parsed['rdf:RDF']) {
    return parseRdf(parsed['rdf:RDF']);
  }

  throw new Error('Unrecognized feed format: not RSS 2.0, Atom, or RSS 1.0');
}

function parseRss2(channel: Record<string, unknown>): ParsedFeed {
  const title = String(channel.title || 'Untitled Feed');
  const items = ensureArray(channel.item);

  const entries: ParsedFeedEntry[] = items.map((item: Record<string, unknown>) => ({
    title: String(item.title || 'Untitled'),
    url: String(item.link || ''),
    publishedAt: parseDate(item.pubDate as string | undefined),
    author: item['dc:creator']
      ? String(item['dc:creator'])
      : item.author ? String(item.author) : undefined,
    summary: extractText(item.description),
  })).filter((e: ParsedFeedEntry) => e.url);

  return { title, entries };
}

function parseAtom(feed: Record<string, unknown>): ParsedFeed {
  const title = extractText(feed.title);
  const items = ensureArray(feed.entry);

  const entries: ParsedFeedEntry[] = items.map((item: Record<string, unknown>) => {
    // Atom links can be an array of objects with rel attributes
    let url = '';
    const link = item.link;
    if (typeof link === 'string') {
      url = link;
    } else if (Array.isArray(link)) {
      const alternate = link.find(
        (l: Record<string, unknown>) =>
          l['@_rel'] === 'alternate' || !l['@_rel']
      );
      url = alternate?.['@_href'] ? String(alternate['@_href']) : '';
    } else if (link && typeof link === 'object') {
      url = String((link as Record<string, unknown>)['@_href'] || '');
    }

    return {
      title: extractText(item.title),
      url,
      publishedAt: parseDate(
        (item.published || item.updated) as string | undefined
      ),
      author: item.author
        ? extractText((item.author as Record<string, unknown>).name)
        : undefined,
      summary: extractText(item.summary || item.content),
    };
  }).filter((e: ParsedFeedEntry) => e.url);

  return { title, entries };
}

function parseRdf(rdf: Record<string, unknown>): ParsedFeed {
  const channel = rdf.channel as Record<string, unknown> | undefined;
  const title = channel ? String(channel.title || 'Untitled Feed') : 'Untitled Feed';
  const items = ensureArray(rdf.item);

  const entries: ParsedFeedEntry[] = items.map((item: Record<string, unknown>) => ({
    title: String(item.title || 'Untitled'),
    url: String(item.link || ''),
    publishedAt: parseDate(item['dc:date'] as string | undefined),
    author: item['dc:creator'] ? String(item['dc:creator']) : undefined,
    summary: extractText(item.description),
  })).filter((e: ParsedFeedEntry) => e.url);

  return { title, entries };
}

/**
 * Ensures a value is always an array.
 * XML parsers return a single object when there's one item, not an array.
 */
function ensureArray(value: unknown): Record<string, unknown>[] {
  if (!value) return [];
  if (Array.isArray(value)) return value as Record<string, unknown>[];
  return [value as Record<string, unknown>];
}

/**
 * Extracts text from a potentially complex XML node.
 * Handles strings, objects with #text, etc.
 */
function extractText(value: unknown): string {
  if (!value) return 'Untitled';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  if (typeof value === 'object' && value !== null) {
    const obj = value as Record<string, unknown>;
    if ('#text' in obj) return String(obj['#text']);
  }
  return String(value);
}

/**
 * Parses a date string from various formats used in RSS/Atom feeds.
 */
function parseDate(dateStr: string | undefined): Date {
  if (!dateStr) return new Date();
  const d = new Date(dateStr);
  return isNaN(d.getTime()) ? new Date() : d;
}
