/** @jsxImportSource hono/jsx */
import type { DailyDigest } from '@tldl/shared';

export interface DisplayEpisode extends DailyDigest {
  isFavorite: boolean;
}

export function formatDuration(seconds?: number): string {
  if (!seconds) return '-';
  return `${Math.round(seconds / 60)} min`;
}

interface EpisodeRowProps {
  episode: DisplayEpisode;
  slugMap: Map<string, string>;
}

export function EpisodeRow({ episode: d, slugMap }: EpisodeRowProps) {
  const favActive = d.isFavorite ? ' active' : '';
  const displayTitle = d.title || d.date;
  const duration = formatDuration(d.duration);
  const slug = slugMap.get(d.id) || d.date;

  return (
    <tr data-episode-id={d.id}>
      <td class="fav-cell">
        <button
          class={`btn-fav${favActive}`}
          onclick={`toggleFavoriteEpisode('${d.id}', this)`}
          title="Favorite"
        >
          &#9733;
        </button>
      </td>
      <td>
        <a href={`/transcript/${slug}`}>{displayTitle}</a>
        <span class="episode-meta">
          {d.date} · {d.articleIds.length} articles · {duration}
        </span>
        {d.tags && d.tags.length > 0 && (
          <details class="episode-tags">
            <summary class="tags-toggle">Tags ({d.tags.length})</summary>
            <div class="tags-list">
              {d.tags.map((t) => (
                <a href={`/episodes?tag=${encodeURIComponent(t)}`} class="tag">{t}</a>
              ))}
            </div>
          </details>
        )}
      </td>
    </tr>
  );
}
