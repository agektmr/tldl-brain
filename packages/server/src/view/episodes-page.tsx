/** @jsxImportSource hono/jsx */
import type { User } from '@tldl/shared';
import { buildTranscriptSlugMap } from '@tldl/shared';
import { Layout } from './layout.js';
import { EpisodeRow } from './components/episode-row.js';
import type { DisplayEpisode } from './components/episode-row.js';

// Re-export so route file can use them
export type { DisplayEpisode };
export { formatDuration } from './components/episode-row.js';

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

interface EpisodesPageProps {
  user: User;
  episodes: DisplayEpisode[];
  currentPage: number;
  totalPages: number;
  total: number;
  favoritesOnly: boolean;
  tag?: string;
}

export function EpisodesPage({
  user,
  episodes,
  currentPage,
  totalPages,
  total,
  favoritesOnly,
  tag,
}: EpisodesPageProps) {
  const slugMap = buildTranscriptSlugMap(episodes);
  const title = tag
    ? `Episodes tagged '${tag}'`
    : favoritesOnly ? '\u2605 Favorite Episodes' : 'All Episodes';

  return (
    <Layout
      title={`${title} - TLDL`}
      bodyClass="episode-table-cards"
      scripts={['/js/common.js', '/js/episodes.js']}
    >
      <div class="header">
        <div>
          <h1>{title}</h1>
          <div class="subtitle">
            {total} {favoritesOnly ? 'favorite ' : ''}episodes total
            {tag && (
              <> · <a href={`/episodes${favoritesOnly ? '?favorites=true' : ''}`} class="link-clear-filter">Clear filter</a></>
            )}
          </div>
        </div>
        <div class="header-right">
          <span class="text-muted text-sm">{user.email}</span>
          <a href="/dashboard#episodes" class="btn btn-secondary">&larr; Dashboard</a>
        </div>
      </div>

      <div class="card">
        <div class="table-container">
          <table>
            <thead>
              <tr>
                <th></th>
                <th>Title</th>
              </tr>
            </thead>
            <tbody>
              {episodes.length > 0 ? (
                episodes.map((e) => <EpisodeRow episode={e} slugMap={slugMap} />)
              ) : (
                <tr>
                  <td colspan={2} class="empty-message">No episodes yet</td>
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
