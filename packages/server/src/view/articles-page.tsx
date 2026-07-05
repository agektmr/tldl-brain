/** @jsxImportSource hono/jsx */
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
  tag?: string;
}

export function ArticlesPage({
  user,
  articles,
  currentPage,
  totalPages,
  total,
  favoritesOnly,
  tag,
}: ArticlesPageProps) {
  const title = tag
    ? `Articles tagged '${tag}'`
    : favoritesOnly ? '\u2605 Favorite Articles' : 'All Articles';

  return (
    <Layout
      title={`${title} - TLDL`}
      bodyClass="article-table-cards"
      scripts={['/js/common.js', '/js/articles.js']}
    >
      <div class="header">
        <div>
          <h1>{title}</h1>
          <div class="subtitle">
            {total} {favoritesOnly ? 'favorite ' : ''}articles total
            {tag && (
              <> · <a href={`/articles${favoritesOnly ? '?favorites=true' : ''}`} class="link-clear-filter">Clear filter</a></>
            )}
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
                <th></th>
              </tr>
            </thead>
            <tbody>
              {articles.length > 0 ? (
                articles.map((a) => <ArticleRow article={a} />)
              ) : (
                <tr>
                  <td colspan={3} class="empty-message">No articles yet</td>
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
