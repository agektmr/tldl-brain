# Hono JSX Components — Articles Page Conversion

**Date:** 2026-03-28
**Scope:** Convert articles page view from string templates to Hono JSX components. Extract a shared `<ArticleRow>` component reusable across pages.

---

## Goal

Replace string-template HTML generation in the articles page with Hono JSX components. Establish the JSX pattern and shared components for future page conversions.

## Files Changed

| File | Action |
|------|--------|
| `packages/server/tsconfig.json` | Add `jsx: "react-jsx"`, `jsxImportSource: "hono/jsx"` |
| `packages/server/src/view/layout.tsx` | New — `<Head>` and `<Layout>` JSX components |
| `packages/server/src/view/layout.ts` | Keep — existing `renderHead()` for unconverted pages |
| `packages/server/src/view/components/article-row.tsx` | New — shared `<ArticleRow>` component |
| `packages/server/src/view/articles-page.tsx` | New — `<ArticlesPage>` JSX component + `<Pagination>` |
| `packages/server/src/view/articles-page.ts` | Delete |
| `packages/server/src/pages/articles-page.ts` | Update import path, use `c.html()` |
| `packages/server/public/app.css` | Move inline styles from articles page |

## Component Architecture

```
<Layout title="...">             // Full HTML document shell
  <ArticlesPage>                 // Page content: header, table, pagination
    <ArticleRow article={a} />   // Shared: fav + title + status + date + actions + summary
    <Pagination />               // Prev/next controls
  </ArticlesPage>
</Layout>
```

## Component Details

### `<Head>` (`view/layout.tsx`)

Renders the `<head>` block. Props:

```ts
interface HeadProps {
  title: string
  stylesheet?: string  // defaults to '/app.css'
}
```

No `inlineStyle` prop — page-specific CSS moves to `app.css`.

### `<Layout>` (`view/layout.tsx`)

Full HTML document wrapper. Renders `<!DOCTYPE html>`, `<html>`, `<Head>`, and `<body>` with children.

```tsx
interface LayoutProps {
  title: string
  stylesheet?: string
  bodyClass?: string
  scripts?: string[]
  children: Child
}
```

### `<ArticleRow>` (`view/components/article-row.tsx`)

Renders a table `<tr>` for an article plus an optional summary expansion row as a JSX fragment. Same columns everywhere — no variants.

**Columns:** fav button | title + source + tags | status | date | actions (re-add, delete)

**Summary row:** Shown below the main row when the article has a `summaryUrl` (external link) or `summary` (expandable details).

Props:

```ts
interface ArticleRowProps {
  article: DisplayArticle
}

// Unified type — replaces both PageArticle and DashboardArticle
interface DisplayArticle extends Article {
  userStatus: UserArticle['status']
  userAddedAt: Date
  isFavorite?: boolean
}
```

Uses `raw()` from `hono/html` for pre-rendered markdown summary HTML.

### `<Pagination>` (inline in `view/articles-page.tsx`)

Simple prev/next pagination. Only rendered when `totalPages > 1`.

### `<ArticlesPage>` (`view/articles-page.tsx`)

Composes `<Layout>`, `<ArticleRow>`, and `<Pagination>`. Receives all data as props from the route handler.

```ts
interface ArticlesPageProps {
  user: User
  articles: DisplayArticle[]
  currentPage: number
  totalPages: number
  total: number
  favoritesOnly: boolean
}
```

## Route Change

**Before:**
```ts
const html = generateArticlesPageHtml(user, articles, page, totalPages, total, favoritesOnly);
c.header('Content-Type', 'text/html; charset=utf-8');
return c.body(html);
```

**After:**
```ts
return c.html(
  <ArticlesPage user={user} articles={articles} currentPage={page}
    totalPages={totalPages} total={total} favoritesOnly={favoritesOnly} />
);
```

## TypeScript Configuration

Add to `packages/server/tsconfig.json`:

```json
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "hono/jsx"
  }
}
```

## HTML Escaping Strategy

- **Text content in JSX expressions `{}`:** Auto-escaped by Hono JSX. Remove manual `escapeHtml()` calls.
- **Markdown summary HTML:** Use `raw()` from `hono/html` to inject pre-rendered trusted HTML.
- **URL attributes in `href`:** Auto-escaped by Hono JSX attribute handling.

## CSS Changes

Move the following inline styles from `articles-page.ts` into `packages/server/public/app.css`:

```css
/* Already scoped to .article-table-cards in app.css — verify these rules exist: */
body { padding: 2rem; }
@media (min-width: 769px) { table { min-width: 380px; } }
@media (max-width: 768px) { body { padding: 0.75rem; } .card { padding: 0.75rem; } }
```

## Backward Compatibility

- `layout.ts` (string version with `renderHead()`) is kept alongside `layout.tsx` — unconverted pages continue to import from `layout.js`.
- `sidebar.ts` stays as-is (not used by articles page).
- `DisplayArticle` type is exported from `article-row.tsx` so the route handler and future pages can use it.

## Testing

- Verify the articles page renders correctly by running the dev server and checking `/articles`.
- Run `pnpm typecheck` to ensure no type errors from the JSX conversion.
- Run existing tests (`pnpm test`) to catch regressions.
