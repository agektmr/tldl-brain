/**
 * Content script for extracting article content from x.com/twitter.com
 * This runs in the context of the page, allowing access to authenticated content
 */

export interface ContentExtractionResult {
  content: string | null;
  error: string | null;
}

/**
 * Extract article or tweet content from the current page
 */
export function extractXContent(): ContentExtractionResult {
  // Try primary selector: Twitter Article view
  const articleView = document.querySelector('[data-testid="twitterArticleReadView"]');
  if (articleView) {
    const text = articleView.textContent?.trim();
    if (text && text.length > 0) {
      return { content: text, error: null };
    }
  }

  // Try secondary selector: Tweet text
  const tweetTexts = document.querySelectorAll('[data-testid="tweetText"]');
  if (tweetTexts.length > 0) {
    const texts: string[] = [];
    tweetTexts.forEach((el) => {
      const text = el.textContent?.trim();
      if (text) {
        texts.push(text);
      }
    });

    if (texts.length > 0) {
      return { content: texts.join('\n\n'), error: null };
    }
  }

  // Neither selector found content
  return {
    content: null,
    error: 'Could not extract content from this page. Make sure you are on an article or tweet page.',
  };
}
