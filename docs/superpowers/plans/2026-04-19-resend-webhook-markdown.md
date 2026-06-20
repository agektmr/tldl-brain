# Resend Webhook Markdown Parsing — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Parse HTML email bodies fetched from Resend into clean Markdown and route them through the normal summarizer job instead of storing the raw body as a synthetic summary.

**Architecture:** Add an `htmlToMarkdown()` helper in `@tldl/server` that runs Mozilla Readability (to extract the article body and drop nav/footer/tracking) and Turndown (to convert the extracted HTML to Markdown). Wire it into `handleResendWebhook` so it stores `fullText` with `status: 'pending'`. Add a guard in the summarizer so pre-populated `fullText` skips `scrapeArticle`.

**Tech Stack:** TypeScript (ESM, Node 20+), Vitest, `jsdom`, `@mozilla/readability`, `turndown`.

**Spec:** `docs/superpowers/specs/2026-04-19-resend-webhook-markdown-design.md`

---

## File Structure

**Create:**
- `packages/server/src/lib/html-to-markdown.ts` — `htmlToMarkdown(html: string): string`
- `packages/server/src/lib/html-to-markdown.test.ts` — Vitest unit tests
- `packages/server/src/lib/webhook-providers/resend.test.ts` — Vitest unit tests for the webhook handler

**Modify:**
- `packages/server/package.json` — add `jsdom`, `@mozilla/readability`, `turndown` deps and `@types/*` devDeps
- `packages/server/src/lib/webhook-providers/resend.ts` — replace regex strip with `htmlToMarkdown`, change Article write to `fullText` + `status: 'pending'`
- `packages/jobs/src/summarizer.ts` — add guard at line ~124 so pre-populated `fullText` skips `scrapeArticle`

---

## Task 1: Add dependencies to `@tldl/server`

**Files:**
- Modify: `packages/server/package.json`

- [ ] **Step 1: Install runtime deps**

Run from the monorepo root:

```bash
pnpm --filter @tldl/server add jsdom @mozilla/readability turndown
```

Expected: `packages/server/package.json` gains these entries under `dependencies`; `pnpm-lock.yaml` is updated.

- [ ] **Step 2: Install type deps**

```bash
pnpm --filter @tldl/server add -D @types/jsdom @types/turndown
```

Expected: `@types/jsdom` and `@types/turndown` appear under `devDependencies`.

- [ ] **Step 3: Verify typecheck still passes**

```bash
pnpm --filter @tldl/server typecheck
```

Expected: PASS (no new code yet, deps should not break existing code).

- [ ] **Step 4: Commit**

```bash
git add packages/server/package.json pnpm-lock.yaml
git commit -m "chore(server): add jsdom, @mozilla/readability, turndown for email parsing"
```

---

## Task 2: Build `htmlToMarkdown` helper (TDD)

**Files:**
- Create: `packages/server/src/lib/html-to-markdown.ts`
- Create: `packages/server/src/lib/html-to-markdown.test.ts`

- [ ] **Step 1: Write the failing test file**

Create `packages/server/src/lib/html-to-markdown.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { htmlToMarkdown } from './html-to-markdown.js';

describe('htmlToMarkdown', () => {
  it('returns empty string for empty input', () => {
    expect(htmlToMarkdown('')).toBe('');
  });

  it('extracts article body and converts to Markdown, dropping nav and footer', () => {
    const html = `
      <html><body>
        <nav><a href="/home">Home</a> <a href="/about">About</a></nav>
        <article>
          <h1>Weekly Newsletter</h1>
          <p>Welcome to this week's <strong>issue</strong>.</p>
          <h2>Top Story</h2>
          <p>Check out <a href="https://example.com/story">this story</a>.</p>
          <ul>
            <li>First item</li>
            <li>Second item</li>
          </ul>
        </article>
        <footer>
          <a href="https://example.com/unsub">Unsubscribe</a>
          <img src="https://tracker.example.com/pixel.gif" width="1" height="1" />
        </footer>
      </body></html>
    `;

    const md = htmlToMarkdown(html);

    expect(md).toContain('Weekly Newsletter');
    expect(md).toContain('Top Story');
    expect(md).toContain('[this story](https://example.com/story)');
    expect(md).toContain('First item');
    expect(md).toContain('Second item');
    expect(md).not.toContain('Unsubscribe');
    expect(md).not.toContain('pixel.gif');
    expect(md).not.toMatch(/Home[\s\S]*About/);
  });

  it('falls back to converting the whole HTML when Readability cannot extract', () => {
    // Very short snippet with no <article>/<main> — Readability typically returns null.
    const html = '<div><p>Hello <em>world</em>.</p></div>';
    const md = htmlToMarkdown(html);
    expect(md).toContain('Hello');
    expect(md).toContain('world');
    expect(md.length).toBeGreaterThan(0);
  });

  it('does not throw on malformed HTML', () => {
    expect(() => htmlToMarkdown('<p>unclosed <strong>tag')).not.toThrow();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
pnpm --filter @tldl/server test -- html-to-markdown
```

Expected: FAIL with `Cannot find module './html-to-markdown.js'` (file does not exist yet).

- [ ] **Step 3: Implement the helper**

Create `packages/server/src/lib/html-to-markdown.ts`:

```ts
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
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
pnpm --filter @tldl/server test -- html-to-markdown
```

Expected: all 4 tests PASS.

- [ ] **Step 5: Typecheck**

```bash
pnpm --filter @tldl/server typecheck
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/server/src/lib/html-to-markdown.ts packages/server/src/lib/html-to-markdown.test.ts
git commit -m "feat(server): add htmlToMarkdown helper using Readability + Turndown"
```

---

## Task 3: Wire the webhook handler to use Markdown + route through summarizer

**Files:**
- Modify: `packages/server/src/lib/webhook-providers/resend.ts` (current content at lines 69–97)
- Create: `packages/server/src/lib/webhook-providers/resend.test.ts`

- [ ] **Step 1: Write the failing test file**

Create `packages/server/src/lib/webhook-providers/resend.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const { mockUserDoc, mockArticleDoc, mockUserArticleDoc, fetchMock } = vi.hoisted(() => ({
  mockUserDoc: { get: vi.fn() },
  mockArticleDoc: { set: vi.fn().mockResolvedValue(undefined) },
  mockUserArticleDoc: { set: vi.fn().mockResolvedValue(undefined) },
  fetchMock: vi.fn(),
}));

vi.mock('../firestore.js', () => ({
  collections: {
    users: { doc: () => mockUserDoc },
    articles: { doc: () => mockArticleDoc },
    userArticles: { doc: () => mockUserArticleDoc },
  },
}));

vi.stubGlobal('fetch', fetchMock);

const { handleResendWebhook } = await import('./resend.js');

function makeApp() {
  const app = new Hono();
  app.post('/hook', async (c) => {
    const payload = (await c.req.json()) as Record<string, unknown>;
    return handleResendWebhook(c, 'user-1', payload);
  });
  return app;
}

function makePayload(data: Record<string, unknown>) {
  return { type: 'email.received', data };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockUserDoc.get.mockResolvedValue({
    data: () => ({
      webhookProviders: { resend: { config: { apiKey: 're_test' } } },
    }),
  });
});

describe('handleResendWebhook', () => {
  it('converts HTML body to Markdown and stores as fullText with status pending', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        html: '<article><h1>Hello</h1><p>World <a href="https://x.test">link</a>.</p></article>',
        text: undefined,
      }),
    });

    const res = await makeApp().request('/hook', {
      method: 'POST',
      body: JSON.stringify(makePayload({
        subject: 'Issue #1',
        from: 'news@example.com',
        email_id: 'em-123',
      })),
    });

    expect(res.status).toBe(200);
    expect(mockArticleDoc.set).toHaveBeenCalledTimes(1);
    const written = mockArticleDoc.set.mock.calls[0][0];
    expect(written.status).toBe('pending');
    expect(written.title).toBe('Issue #1');
    expect(written.hostname).toBe('example.com');
    expect(typeof written.fullText).toBe('string');
    expect(written.fullText).toContain('Hello');
    expect(written.fullText).toContain('[link](https://x.test)');
    expect(written.summary).toBeUndefined();
  });

  it('uses text body as-is when html is missing', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ text: 'Plain text newsletter body.' }),
    });

    const res = await makeApp().request('/hook', {
      method: 'POST',
      body: JSON.stringify(makePayload({
        subject: 'Plain',
        from: 'news@example.com',
        email_id: 'em-124',
      })),
    });

    expect(res.status).toBe(200);
    const written = mockArticleDoc.set.mock.calls[0][0];
    expect(written.fullText).toBe('Plain text newsletter body.');
    expect(written.status).toBe('pending');
  });

  it('returns ignored empty_body when no content is present', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({}),
    });

    const res = await makeApp().request('/hook', {
      method: 'POST',
      body: JSON.stringify(makePayload({
        subject: 'Empty',
        from: 'news@example.com',
        email_id: 'em-125',
      })),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ status: 'ignored', reason: 'empty_body' });
    expect(mockArticleDoc.set).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
pnpm --filter @tldl/server test -- resend
```

Expected: FAIL. The first two tests fail because the current handler writes `summary` with `status: 'summarized'`, not `fullText` with `status: 'pending'`.

- [ ] **Step 3: Update the webhook handler**

In `packages/server/src/lib/webhook-providers/resend.ts`:

Add an import near the top (line 3–5 area):

```ts
import { htmlToMarkdown } from '../html-to-markdown.js';
```

Replace the current extraction block (lines 69–77):

```ts
  let emailContent = textBody || '';
  if (!emailContent && htmlBody) {
    emailContent = htmlBody.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  if (!emailContent) {
    console.log('[webhook/resend] ignored: empty_body', { hasText: !!textBody, hasHtml: !!htmlBody });
    return c.json({ status: 'ignored', reason: 'empty_body' }, 200);
  }
```

with:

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
    console.log('[webhook/resend] conversion failed', {
      emailId,
      err: (err as Error)?.message,
    });
    return c.json({ status: 'ignored', reason: 'conversion_failed' }, 200);
  }

  if (!markdown) {
    console.log('[webhook/resend] ignored: empty_body', {
      hasText: !!textBody,
      hasHtml: !!htmlBody,
    });
    return c.json({ status: 'ignored', reason: 'empty_body' }, 200);
  }
```

Replace the Article creation block (lines 88–97):

```ts
  const newArticle: Omit<Article, 'id'> = {
    url: syntheticUrl,
    canonicalUrl: syntheticUrl,
    urlHash,
    title: subject,
    hostname: senderDomain,
    summary: emailContent,
    status: 'summarized',
    addedAt: now,
  };
```

with:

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

- [ ] **Step 4: Run tests to verify they pass**

```bash
pnpm --filter @tldl/server test -- resend
```

Expected: all 3 tests PASS.

- [ ] **Step 5: Full server test + typecheck**

```bash
pnpm --filter @tldl/server test
pnpm --filter @tldl/server typecheck
```

Expected: all tests PASS; typecheck PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/server/src/lib/webhook-providers/resend.ts packages/server/src/lib/webhook-providers/resend.test.ts
git commit -m "feat(server): convert Resend email HTML to Markdown, route through summarizer"
```

---

## Task 4: Summarizer skips scrape when `fullText` already present

**Files:**
- Modify: `packages/jobs/src/summarizer.ts` (lines 122–128)

- [ ] **Step 1: Inspect current code**

Open `packages/jobs/src/summarizer.ts` and locate the block around lines 122–128:

```ts
        console.log(`\n📄 [${userId}] ${title}`);
        try {
          const scraped = await scrapeArticle(url);
          if (!scraped.content || scraped.content.length < 100) {
            throw new Error('Insufficient content scraped');
          }
```

- [ ] **Step 2: Add the guard**

Replace those lines with:

```ts
        console.log(`\n📄 [${userId}] ${title}`);
        try {
          let scraped: Awaited<ReturnType<typeof scrapeArticle>>;
          if (data.fullText) {
            console.log('   ⏭️ using pre-fetched fullText, skipping scrape');
            scraped = {
              title: (data.title as string) || title,
              content: data.fullText as string,
            };
          } else {
            scraped = await scrapeArticle(url);
            if (!scraped.content || scraped.content.length < 100) {
              throw new Error('Insufficient content scraped');
            }
          }
```

Rationale: preserves the existing ≥100-char minimum for scraped content (where thin content usually means the scraper failed), but accepts any non-empty `fullText` since the webhook has already validated presence. The webhook's own pipeline guards against empty bodies.

- [ ] **Step 3: Typecheck**

```bash
pnpm --filter @tldl/jobs typecheck
```

Expected: PASS.

- [ ] **Step 4: Sanity-check the summarizer against the emulator**

Start the emulator in one shell:

```bash
pnpm emulator
```

In another shell, seed one Article with `status: 'pending'` and non-empty `fullText` plus a matching `UserArticle` for a test user that has a valid `geminiApiKey` encrypted blob. (If you do not already have a convenient seeding script, inline it with `tsx -e` using the `@tldl/jobs` firestore client.) Then run:

```bash
pnpm summarizer:local
```

Expected log: the line `⏭️ using pre-fetched fullText, skipping scrape` appears, Puppeteer is not launched for that article, and the Article's `status` becomes `summarized` with a `summaryUrl` populated.

If you lack a seeding script, skip this step — the unit tests for the webhook (Task 3) already verify the write shape, and the summarizer change is a minimal, type-safe guard.

- [ ] **Step 5: Commit**

```bash
git add packages/jobs/src/summarizer.ts
git commit -m "feat(jobs): skip scrape in summarizer when fullText is already populated"
```

---

## Task 5: Final verification

**Files:** none (verification only)

- [ ] **Step 1: Run all tests across the monorepo**

```bash
pnpm test
```

Expected: all packages PASS.

- [ ] **Step 2: Typecheck everything**

```bash
pnpm typecheck
```

Expected: PASS.

- [ ] **Step 3: Lint**

```bash
pnpm lint
```

Expected: PASS (no new warnings introduced).

- [ ] **Step 4: Review the log of this feature**

```bash
git log --oneline -n 5
```

Expected: four feature commits (deps, htmlToMarkdown, webhook, summarizer guard) on top of the spec commit.

---

## Self-Review Notes

- **Spec coverage:** Task 2 covers the new `htmlToMarkdown` module; Task 3 covers the webhook changes (HTML-first, fallback to text, `fullText`/`status: 'pending'` write, `conversion_failed` error path); Task 4 covers the summarizer skip-scrape guard; Task 1 covers the new dependencies. Testing plan covers the three test buckets called out in the spec (html-to-markdown, resend, summarizer — the last one as a manual/emulator sanity check due to Puppeteer/Gemini dependencies).
- **Placeholders:** none.
- **Type consistency:** `htmlToMarkdown(html: string): string` used identically in webhook handler and tests. Article fields (`fullText`, `status`, `summary` omission) consistent with `packages/shared/src/types.ts`.
