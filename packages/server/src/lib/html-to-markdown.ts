import { JSDOM } from 'jsdom';
import { Readability } from '@mozilla/readability';
import TurndownService from 'turndown';

function makeTurndown(): TurndownService {
  return new TurndownService({
    headingStyle: 'atx',
    bulletListMarker: '-',
    emDelimiter: '*',
    codeBlockStyle: 'fenced',
  });
}

/**
 * Convert an HTML email body to Markdown.
 *
 * Pipeline:
 *   1. Parse with JSDOM.
 *   2. Run Mozilla Readability to extract the main article body
 *      (drops nav, footer, unsubscribe blocks, tracking pixels).
 *   3. Convert with Turndown.
 *   4. If Readability returns null, fall back to converting the full
 *      document body so we never return empty for a non-empty input.
 */
export function htmlToMarkdown(html: string): string {
  if (!html) return '';

  // JSDOM needs a base URL so Readability can resolve relative links;
  // `email.local` is a non-routable placeholder — we never fetch it.
  const dom = new JSDOM(html, { url: 'https://email.local/' });
  const td = makeTurndown();

  let extractedHtml: string | null = null;
  try {
    const reader = new Readability(dom.window.document.cloneNode(true) as Document);
    const article = reader.parse();
    if (article?.content) {
      extractedHtml = article.content;
    }
  } catch (err) {
    console.log('[html-to-markdown] readability failed', {
      err: (err as Error)?.message,
    });
  }

  const source = extractedHtml ?? dom.window.document.body?.innerHTML ?? html;
  return td.turndown(source).trim();
}
