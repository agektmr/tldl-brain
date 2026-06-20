import puppeteer from 'puppeteer';
import { JSDOM } from 'jsdom';
import { Readability } from '@mozilla/readability';
import { MAX_PAGES_TO_SCRAPE } from '@tldl/shared';

export interface ScrapedContent {
  title: string;
  content: string;
  excerpt?: string;
  linkCanonical?: string; // Value from <link rel="canonical">
  ogUrl?: string; // Value from <meta property="og:url">
}

/**
 * Scrape article content with multi-page support
 */
export async function scrapeArticle(
  url: string,
  maxPages = MAX_PAGES_TO_SCRAPE
): Promise<ScrapedContent> {
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const page = await browser.newPage();

    // Set a reasonable user agent
    await page.setUserAgent(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    );

    let allContent = '';
    let title = '';
    let excerpt = '';
    let linkCanonical: string | undefined;
    let ogUrl: string | undefined;
    let currentUrl: string | null = url;
    let pageCount = 0;

    while (currentUrl && pageCount < maxPages) {
      console.log(`Scraping page ${pageCount + 1}: ${currentUrl}`);

      await page.goto(currentUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      });

      // Wait for content to load
      await page.waitForSelector('body', { timeout: 5000 });

      const html = await page.content();
      const dom = new JSDOM(html, { url: currentUrl });
      const reader = new Readability(dom.window.document);
      const article = reader.parse();

      if (article) {
        if (pageCount === 0) {
          title = article.title || '';
          excerpt = article.excerpt || '';

          // Extract canonical URL from first page only
          const canonicalData = await page.evaluate(() => {
            const canonical = document.querySelector(
              'link[rel="canonical"]'
            ) as HTMLLinkElement | null;
            const ogUrlMeta = document.querySelector(
              'meta[property="og:url"]'
            ) as HTMLMetaElement | null;
            return {
              linkCanonical: canonical?.href || undefined,
              ogUrl: ogUrlMeta?.content || undefined,
            };
          });
          linkCanonical = canonicalData.linkCanonical;
          ogUrl = canonicalData.ogUrl;
        }
        allContent += (article.textContent || '') + '\n\n';
      }

      pageCount++;

      // Try to find next page link - ONLY use link[rel="next"] for reliability
      // Other heuristics like "Next" text can match unrelated navigation links
      currentUrl = await page.evaluate(() => {
        // Check for <link rel="next"> in head (standard pagination indicator)
        const linkNext = document.querySelector('link[rel="next"]') as HTMLLinkElement | null;
        return linkNext?.href || null;
      });
    }

    return {
      title,
      content: allContent.trim(),
      excerpt,
      linkCanonical,
      ogUrl,
    };

  } finally {
    await browser.close();
  }
}
