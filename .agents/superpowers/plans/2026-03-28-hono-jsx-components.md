# Hono JSX Components — Articles Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert the articles page from string template HTML to Hono JSX components, with a shared `<ArticleRow>` component reusable across pages.

**Architecture:** Add JSX support to the server package's tsconfig. Create shared JSX components (`<Layout>`, `<Head>`, `<ArticleRow>`) in `view/` alongside the existing string-template files. Convert the articles page view to JSX and update its route to use `c.html()`. Existing string-template pages remain untouched.

**Tech Stack:** Hono JSX (`hono/jsx`), `raw()` from `hono/html` for trusted HTML injection.

---

### Task 1: Configure JSX in TypeScript

**Files:**
- Modify: `packages/server/tsconfig.json`

- [ ] **Step 1: Add JSX compiler options**

Edit `packages/server/tsconfig.json` to:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "./dist",
    "rootDir": "./src",
    "jsx": "react-jsx",
    "jsxImportSource": "hono/jsx"
  },
  "include": ["src/**/*"]
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `cd /Users/agektmr/Development/tldl-app && pnpm --filter @tldl/server typecheck`
Expected: No errors (existing `.ts` files are unaffected by adding JSX config).

- [ ] **Step 3: Commit**

```bash
git add packages/server/tsconfig.json
git commit -m "feat(server): enable Hono JSX support in tsconfig"
```

---

### Task 2: Create `<Head>` and `<Layout>` JSX components

**Files:**
- Create: `packages/server/src/view/layout.tsx`

The existing `packages/server/src/view/layout.ts` stays as-is for unconverted pages. The new `.tsx` file exports JSX components.

- [ ] **Step 1: Create `layout.tsx` with `<Head>` and `<Layout>` components**

Create `packages/server/src/view/layout.tsx`:

```tsx
import type { Child } from 'hono/jsx';
import { config } from '@tldl/shared';

interface HeadProps {
  title: string;
  stylesheet?: string;
}

export function Head({ title, stylesheet = '/app.css' }: HeadProps) {
  return (
    <head>
      <meta charset="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <meta name="theme-color" content="#6366f1" />
      <meta name="apple-mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
      <meta name="extension-id" content={config.EXTENSION_ID} />
      <title>{title}</title>
      <link rel="stylesheet" href={stylesheet} />
      <link rel="manifest" href="/manifest.json" />
      <link rel="icon" href="/icon-192.svg" />
      <link rel="apple-touch-icon" href="/icon-192.svg" />
    </head>
  );
}

interface LayoutProps {
  title: string;
  stylesheet?: string;
  bodyClass?: string;
  scripts?: string[];
  children: Child;
}

export function Layout({ title, stylesheet, bodyClass, scripts, children }: LayoutProps) {
  return (
    <html lang="en">
      <Head title={title} stylesheet={stylesheet} />
      <body class={bodyClass}>
        {children}
        {scripts?.map((src) => (
          <script src={src} />
        ))}
      </body>
    </html>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `cd /Users/agektmr/Development/tldl-app && pnpm --filter @tldl/server typecheck`
Expected: No errors.

- [ ] **Step 3: Commit**

```bash
git add packages/server/src/view/layout.tsx
git commit -m "feat(server): add Head and Layout JSX components"
```

---

### Task 3: Create shared `<ArticleRow>` JSX component

**Files:**
- Create: `packages/server/src/view/components/article-row.tsx`

- [ ] **Step 1: Create the `<ArticleRow>` component**

Create `packages/server/src/view/components/article-row.tsx`:

```tsx
import { raw } from 'hono/html';
import type { Article, UserArticle } from '@tldl/shared';
import { renderMarkdownSummary } from '../../lib/markdown.js';
import { formatDate } from '../../lib/html-utils.js';

export interface DisplayArticle extends Article {
  userStatus: UserArticle['status'];
  userAddedAt: Date;
  isFavorite?: boolean;
}

function getDisplayStatus(a: DisplayArticle): string {
  if (a.status === 'failed') return 'failed';
  if (a.status === 'pending') return 'pending';
  if (a.userStatus === 'podcasted') return 'podcasted';
  return 'summarized';
}

function isToday(date: Date): boolean {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d.getTime() === today.getTime();
}

export function ArticleRow({ article: a }: { article: DisplayArticle }) {
  const canDelete = a.userStatus === 'pending';
  const addedToday = isToday(a.userAddedAt);
  const status = getDisplayStatus(a);
  const favActive = a.isFavorite ? ' active' : '';

  return (
    <>
      <tr data-article-id={a.id}>
        <td class="fav-cell">
          <button class={`btn-fav${favActive}`} onclick={`toggleFavoriteArticle('${a.id}', this)`} title="Favorite">
            &#9733;
          </button>
        </td>
        <td>
          <span class="article-title">
            <a href={a.url} target="_blank">{a.title}</a>
          </span>
          <button class="btn-edit" onclick={`editTitle('${a.id}', this)`} title="Edit title">
            &#9998;
          </button>
          <span class="article-source">{a.hostname}</span>
          {a.tags && a.tags.length > 0 && (
            <div class="article-tags">
              {a.tags.map((t) => (
                <span class="tag">{t}</span>
              ))}
            </div>
          )}
        </td>
        <td>
          <span class={`status status-${status}`}>{status}</span>
        </td>
        <td>{formatDate(a.userAddedAt)}</td>
        <td class="actions-cell">
          {!addedToday && (
            <button class="btn-add" onclick={`readdArticle('${a.id}', this)`} title="Add to upcoming podcast">
              &#10133;
            </button>
          )}
          {canDelete && (
            <button class="btn-delete" onclick={`deleteArticle('${a.id}', this)`} title="Remove article">
              &#10005;
            </button>
          )}
        </td>
      </tr>
      {a.summaryUrl ? (
        <tr class="summary-row" data-article-id={a.id}>
          <td colspan={5}>
            <a href={a.summaryUrl} target="_blank">View summary &rarr;</a>
          </td>
        </tr>
      ) : a.summary ? (
        <tr class="summary-row" data-article-id={a.id}>
          <td colspan={5}>
            <details class="summary-expand">
              <summary>Show summary</summary>
              <div class="summary-content">{raw(renderMarkdownSummary(a.summary))}</div>
            </details>
          </td>
        </tr>
      ) : null}
    </>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `cd /Users/agektmr/Development/tldl-app && pnpm --filter @tldl/server typecheck`
Expected: No errors.

- [ ] **Step 3: Commit**

```bash
git add packages/server/src/view/components/article-row.tsx
git commit -m "feat(server): add shared ArticleRow JSX component"
```

---

### Task 4: Convert articles page view to JSX

**Files:**
- Create: `packages/server/src/view/articles-page.tsx`
- Delete: `packages/server/src/view/articles-page.ts`

- [ ] **Step 1: Create `articles-page.tsx`**

Create `packages/server/src/view/articles-page.tsx`:

```tsx
import type { User } from '@tldl/shared';
import { Layout } from './layout.js';
import { ArticleRow } from './components/article-row.js';
import type { DisplayArticle } from './components/article-row.js';

// Re-export so the route file can use it
export type { DisplayArticle };

interface PaginationProps {
  currentPage: number;
  totalPages: number;
}

function Pagination({ currentPage, totalPages }: PaginationProps) {
  if (totalPages <= 1) return null;
  return (
    <div class="pagination">
      <button onclick={`goToPage(${currentPage - 1})`} disabled={currentPage <= 1}>
        &larr; Previous
      </button>
      <span class="pagination-info">Page {currentPage} of {totalPages}</span>
      <button onclick={`goToPage(${currentPage + 1})`} disabled={currentPage >= totalPages}>
        Next &rarr;
      </button>
    </div>
  );
}

interface ArticlesPageProps {
  user: User;
  articles: DisplayArticle[];
  currentPage: number;
  totalPages: number;
  total: number;
  favoritesOnly: boolean;
}

export function ArticlesPage({
  user,
  articles,
  currentPage,
  totalPages,
  total,
  favoritesOnly,
}: ArticlesPageProps) {
  return (
    <Layout
      title={`${favoritesOnly ? 'Favorite Articles' : 'All Articles'} - TLDL`}
      bodyClass="article-table-cards"
      scripts={['/js/common.js', '/js/articles.js']}
    >
      <div class="header">
        <div>
          <h1>{favoritesOnly ? '\u2605 Favorite Articles' : 'All Articles'}</h1>
          <div class="subtitle">
            {total} {favoritesOnly ? 'favorite ' : ''}articles total
          </div>
        </div>
        <div class="header-right">
          <span class="text-muted text-sm">{user.email}</span>
          <a href="/dashboard" class="btn btn-secondary">&larr; Dashboard</a>
        </div>
      </div>

      <div class="card">
        <div class="table-container">
          <table>
            <thead>
              <tr>
                <th></th>
                <th>Title</th>
                <th>Status</th>
                <th>Added</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {articles.length > 0 ? (
                articles.map((a) => <ArticleRow article={a} />)
              ) : (
                <tr>
                  <td colspan={5} class="empty-message">No articles yet</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination currentPage={currentPage} totalPages={totalPages} />
      </div>
    </Layout>
  );
}
```

- [ ] **Step 2: Delete the old string-template version**

Run: `rm packages/server/src/view/articles-page.ts`

- [ ] **Step 3: Verify TypeScript compiles**

Run: `cd /Users/agektmr/Development/tldl-app && pnpm --filter @tldl/server typecheck`
Expected: Errors in `packages/server/src/pages/articles-page.ts` (import path still points to the old file). This is expected — we fix it in Task 5.

- [ ] **Step 4: Commit**

```bash
git add packages/server/src/view/articles-page.tsx
git rm packages/server/src/view/articles-page.ts
git commit -m "feat(server): convert articles page view to Hono JSX"
```

---

### Task 5: Update articles page route to use JSX

**Files:**
- Modify: `packages/server/src/pages/articles-page.ts`

- [ ] **Step 1: Update the route handler**

Replace the imports and handler in `packages/server/src/pages/articles-page.ts`.

Change the imports at the top from:

```ts
import type { Article, UserArticle } from '@tldl/shared';
import type { AppVariables } from '../lib/types.js';
import { PageArticle, generateArticlesPageHtml } from '../view/articles-page.js';
```

to:

```ts
import type { Article, UserArticle } from '@tldl/shared';
import type { AppVariables } from '../lib/types.js';
import { ArticlesPage } from '../view/articles-page.js';
import type { DisplayArticle } from '../view/articles-page.js';
```

In the `fetchArticles` function, change the return type annotation from `PageArticle[]` to `DisplayArticle[]`:

```ts
  const articles: DisplayArticle[] = userArticlesSnapshot.docs
```

Change the route handler at the bottom from:

```ts
app.get('/', authMiddleware, async (c) => {
  const user = c.get('user');
  const userId = c.get('userId');
  const page = Math.max(1, parseInt(c.req.query('page') || '1', 10));
  const favoritesOnly = c.req.query('favorites') === 'true';

  const { articles, total, totalPages } = await fetchArticles(userId, page, favoritesOnly);

  const html = generateArticlesPageHtml(user, articles, page, totalPages, total, favoritesOnly);

  c.header('Content-Type', 'text/html; charset=utf-8');
  return c.body(html);
});
```

to:

```ts
app.get('/', authMiddleware, async (c) => {
  const user = c.get('user');
  const userId = c.get('userId');
  const page = Math.max(1, parseInt(c.req.query('page') || '1', 10));
  const favoritesOnly = c.req.query('favorites') === 'true';

  const { articles, total, totalPages } = await fetchArticles(userId, page, favoritesOnly);

  return c.html(
    <ArticlesPage
      user={user}
      articles={articles}
      currentPage={page}
      totalPages={totalPages}
      total={total}
      favoritesOnly={favoritesOnly}
    />
  );
});
```

**Important:** Since this file now contains JSX, rename it from `.ts` to `.tsx`:

Run: `mv packages/server/src/pages/articles-page.ts packages/server/src/pages/articles-page.tsx`

- [ ] **Step 2: Update the import in `index.ts`**

In `packages/server/src/index.ts`, change:

```ts
import { articlesPageRoutes } from './pages/articles-page.js';
```

No change needed — TypeScript's module resolution with `"moduleResolution": "bundler"` resolves `.js` imports to both `.ts` and `.tsx` files. The import stays the same.

Verify this is correct by checking tsconfig.base.json uses `"moduleResolution": "bundler"`.

- [ ] **Step 3: Verify TypeScript compiles**

Run: `cd /Users/agektmr/Development/tldl-app && pnpm --filter @tldl/server typecheck`
Expected: No errors.

- [ ] **Step 4: Verify the page renders**

Run: `cd /Users/agektmr/Development/tldl-app && pnpm dev`
Navigate to `/articles` in a browser and verify:
- The page renders with the same layout as before
- Article rows show fav button, title, status, date, and action buttons
- Summary expansion works
- Pagination works (if applicable)

- [ ] **Step 5: Commit**

```bash
git add packages/server/src/pages/articles-page.tsx packages/server/src/index.ts
git rm packages/server/src/pages/articles-page.ts
git commit -m "feat(server): update articles route to render JSX components"
```

---

### Task 6: Move inline CSS to app.css

**Files:**
- Modify: `packages/server/public/app.css`

The old `articles-page.ts` had inline styles:

```css
body { padding: 2rem; }
@media (min-width: 769px) { table { min-width: 380px; } }
@media (max-width: 768px) { body { padding: 0.75rem; } .card { padding: 0.75rem; } }
```

- [ ] **Step 1: Check if these styles already exist in app.css**

The `body { padding: 2rem }` rule — the articles page is a standalone (non-sidebar) page. Check whether there's already a scoped rule for standalone page body padding.

Looking at the existing CSS: the standalone pages (articles, episodes, transcript, add) all set `body { padding: 2rem }` via their own inline styles. Since we're removing inline styles, add a scoped rule to `app.css`.

Add the following at the end of `app.css` (before any existing standalone-page sections, or after the transcript-page section):

```css
/* --- Standalone page layout (non-sidebar pages) --- */
.article-table-cards:not(.sidebar-layout) {
  padding: 2rem;
}
@media (max-width: 768px) {
  .article-table-cards:not(.sidebar-layout) {
    padding: 0.75rem;
  }
  .article-table-cards:not(.sidebar-layout) .card {
    padding: 0.75rem;
  }
}
```

The `@media (min-width: 769px) { table { min-width: 380px; } }` rule already exists in `app.css` at line 712 scoped to `.sidebar-layout table`. For the standalone articles page, the table doesn't need a `min-width` constraint (the page has full width), so this rule is not needed.

- [ ] **Step 2: Verify TypeScript compiles and run tests**

Run: `cd /Users/agektmr/Development/tldl-app && pnpm --filter @tldl/server typecheck && pnpm --filter @tldl/server test`
Expected: No errors, all tests pass.

- [ ] **Step 3: Commit**

```bash
git add packages/server/public/app.css
git commit -m "style: move articles page inline CSS to app.css"
```

---

### Task 7: Run full test suite

- [ ] **Step 1: Run typecheck across all packages**

Run: `cd /Users/agektmr/Development/tldl-app && pnpm typecheck`
Expected: No errors across any package.

- [ ] **Step 2: Run all tests**

Run: `cd /Users/agektmr/Development/tldl-app && pnpm test`
Expected: All tests pass.

- [ ] **Step 3: Manual smoke test**

Start dev server and verify:
1. `/articles` renders correctly with article rows, pagination
2. `/dashboard` still renders correctly (uses old string templates, unaffected)
3. Favorites toggle, delete, re-add buttons work on `/articles`
