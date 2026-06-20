# Resend Webhook: Parse Email Content to Markdown

**Date:** 2026-04-19
**Status:** Approved

## Problem

The Resend webhook handler (`packages/server/src/lib/webhook-providers/resend.ts`) fetches a received email from the Resend API and stores its body as the Article's `summary` with `status: 'summarized'`, bypassing the hourly summarizer job.

The current content extraction is crude:

- If the fetched email has a `text` body, it is used as-is.
- Otherwise the `html` body is stripped with a single regex (`<[^>]*>` → space), losing all structure (links, headings, lists) and leaving tracking pixels, unsubscribe footers, and promotional boilerplate mixed in with the article body.

The result is low-quality input for the downstream podcast pipeline. Because these articles are also marked `summarized` directly, a full newsletter becomes the "summary" read aloud — skipping the normalization that every other article source goes through.

## Goal

After the webhook fetches the email from Resend, convert the email content to clean Markdown and route it through the normal summarizer flow so the output is consistent with scraped web articles.

## Design

### Content extraction strategy (HTML-first)

1. Prefer the `html` body from the Resend API response.
2. Pass HTML through `JSDOM` → `@mozilla/readability` to extract the main article body, dropping nav, footers, unsubscribe blocks, tracking pixels, and promotional boilerplate.
3. Convert the extracted HTML to Markdown with `turndown`.
4. If Readability returns `null` (unrecognizable HTML), fall back to running Turndown on the full HTML so the webhook never returns empty content for a non-empty email.
5. If no `html` body is present, use the `text` body as-is (plain text is already usable as Markdown).
6. If both bodies are missing or the converted result is empty, keep the current `empty_body` ignored response (HTTP 200).

### New module: `packages/server/src/lib/html-to-markdown.ts`

A single exported function:

```ts
export function htmlToMarkdown(html: string): string
```

- Parses `html` with `JSDOM`.
- Runs `Readability` to extract the main article body.
- Converts extracted HTML with a `TurndownService` configured with ATX headings, `-` bullets, and `*` emphasis markers.
- Falls back to converting the full HTML if Readability extraction fails.
- Returns a trimmed Markdown string (may be empty; callers handle empty results).

### New dependencies

Add to `packages/server/package.json`:

- `jsdom`
- `@mozilla/readability`
- `turndown`
- `@types/jsdom` (dev)
- `@types/turndown` (dev)

`@mozilla/readability` is already used in `@tldl/jobs` for article scraping, so the pattern is established in the monorepo.

### Changes in `packages/server/src/lib/webhook-providers/resend.ts`

Replace the current content-extraction block (lines 69–77 in the current file):

```ts
let emailContent = textBody || '';
if (!emailContent && htmlBody) {
  emailContent = htmlBody.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}
if (!emailContent) {
  return c.json({ status: 'ignored', reason: 'empty_body' }, 200);
}
```

with an HTML-first conversion:

```ts
let markdown = '';
try {
  if (htmlBody) {
    markdown = htmlToMarkdown(htmlBody);
  }
  if (!markdown && textBody) {
    markdown = textBody;
  }
} catch (err) {
  console.log('[webhook/resend] conversion failed', { emailId, err: (err as Error)?.message });
  return c.json({ status: 'ignored', reason: 'conversion_failed' }, 200);
}
if (!markdown) {
  return c.json({ status: 'ignored', reason: 'empty_body' }, 200);
}
```

Replace the Article creation (lines 88–97) so the email routes through the summarizer instead of bypassing it:

```ts
const newArticle: Omit<Article, 'id'> = {
  url: syntheticUrl,
  canonicalUrl: syntheticUrl,
  urlHash,
  title: subject,
  hostname: senderDomain,
  fullText: markdown,
  status: 'pending',
  addedAt: now,
};
```

Changes vs. current code:

- `summary` field removed from the write.
- `fullText` field added with the converted Markdown.
- `status` changed from `'summarized'` to `'pending'`.

The `UserArticle` write and response body are unchanged.

### Change in `packages/jobs/src/summarizer.ts`

At line 124, add a guard so pre-fetched content (from the webhook) skips `scrapeArticle`. The synthetic `email://{svixId}` URL would fail Puppeteer anyway.

```ts
let scraped: ScrapedContent;
if (data.fullText) {
  scraped = {
    title: data.title as string,
    content: data.fullText as string,
  };
} else {
  scraped = await scrapeArticle(url);
  if (!scraped.content || scraped.content.length < 100) {
    throw new Error('Insufficient content scraped');
  }
}
```

Everything downstream — `summarizeArticle` call, canonical URL resolution, GCS upload, tag propagation, status update — remains identical. This path also makes the summarizer reusable for any future source that supplies pre-fetched content.

## Error handling

- **Readability returns `null` or throws:** `htmlToMarkdown` falls back to converting the full HTML with Turndown; logged but not surfaced.
- **Turndown throws:** caught in the webhook handler; returns HTTP 200 with `reason: 'conversion_failed'`. Webhooks must not 5xx — Resend would retry indefinitely.
- **Converted Markdown is empty:** existing `empty_body` ignored response (HTTP 200).
- **Summarizer failures:** unchanged — existing `createNotification` paths handle Gemini errors, quota, and generic summarization failures for the user whose email arrived.

## Testing

1. **Unit test** `packages/server/src/lib/html-to-markdown.test.ts`:
   - Fixture newsletter HTML with a header nav, article body containing headings + links + a bulleted list, and a footer with unsubscribe link + 1×1 tracking image.
   - Asserts: headings, links, and list items appear in the Markdown output; nav text, unsubscribe text, and image URL do not.
   - Separate case: malformed HTML that Readability can't extract → output still non-empty (fallback path).
   - Separate case: empty string input → output empty string, no throw.

2. **Resend webhook test** (`packages/server/src/lib/webhook-providers/resend.test.ts`, new or existing):
   - Given a payload whose Resend API response has an `html` body, the created Article has `fullText` set to converted Markdown and `status: 'pending'`.
   - Given a response with only `text`, the created Article's `fullText` equals the text body.
   - Given a response with neither, the handler returns `ignored` with `reason: 'empty_body'`.

3. **Summarizer test** (`packages/jobs/src/summarizer.test.ts` or similar):
   - An Article with pre-populated `fullText` and `status: 'pending'` is processed without calling `scrapeArticle`, and its `status` becomes `'summarized'` with the Gemini-produced summary stored per existing logic.

## Out of scope

- Changing the synthetic URL scheme (`email://{svixId}`).
- Deduplicating emails across users.
- Rendering inline images from emails.
- Supporting other email providers beyond Resend.
- Changing how the podcaster consumes summarized articles.
