/** @jsxImportSource hono/jsx */
import { raw } from 'hono/html';
import type { Article, UserArticle } from '@tldl/shared';
import { renderMarkdownSummary } from '../../lib/markdown.js';
import { formatDate } from '../../lib/html-utils.js';

export interface DisplayArticle extends Article {
  userStatus: UserArticle['status'];
  userAddedAt: Date;
  isFavorite?: boolean;
  socialDraftJa?: string;
  socialDraftEn?: string;
  socialStatus?: string;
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
            {a.url.startsWith('email://') ? (
              <span>{a.title}</span>
            ) : (
              <a href={a.url} target="_blank">{a.title}</a>
            )}
          </span>
          <button class="btn-edit" onclick={`editTitle('${a.id}', this)`} title="Edit title">
            &#9998;
          </button>
          <span class="article-meta">
            {a.hostname} · <span class={`status status-${status}`}>{status}</span> · {formatDate(a.userAddedAt)}
          </span>
          {a.tags && a.tags.length > 0 && (
            <details class="article-tags">
              <summary class="tags-toggle">Tags ({a.tags.length})</summary>
              <div class="tags-list">
                {a.tags.map((t) => (
                  <a href={`/articles?tag=${encodeURIComponent(t)}`} class="tag">{t}</a>
                ))}
              </div>
            </details>
          )}
        </td>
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
          <td></td>
          <td colspan={2}>
            <a href={a.summaryUrl} target="_blank">View summary &rarr;</a>
          </td>
        </tr>
      ) : a.summary ? (
        <tr class="summary-row" data-article-id={a.id}>
          <td></td>
          <td colspan={2}>
            <details class="summary-expand">
              <summary>Show summary</summary>
              <div class="summary-content">{raw(renderMarkdownSummary(a.summary))}</div>
            </details>
          </td>
        </tr>
      ) : null}
      {(a.socialDraftJa || a.socialDraftEn) ? (
        <tr class="summary-row" data-article-id={a.id}>
          <td></td>
          <td colspan={2}>
            <details class="summary-expand">
              <summary>Social Draft ▶</summary>
              <div class="summary-content">
                {a.socialDraftJa && (
                  <div style="margin-bottom:.75rem;">
                    <strong>JA</strong>
                    <p>{a.socialDraftJa}</p>
                    <a class="btn-small" href={`https://x.com/intent/tweet?text=${encodeURIComponent(a.socialDraftJa)}`} target="_blank">Post X (JA)</a>
                    <a class="btn-small" href={`https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(a.socialDraftJa || '')}`} target="_blank">Post LinkedIn (JA)</a>
                  </div>
                )}
                {a.socialDraftEn && (
                  <div>
                    <strong>EN</strong>
                    <p>{a.socialDraftEn}</p>
                    <a class="btn-small" href={`https://x.com/intent/tweet?text=${encodeURIComponent(a.socialDraftEn)}`} target="_blank">Post X (EN)</a>
                    <a class="btn-small" href={`https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(a.socialDraftEn || '')}`} target="_blank">Post LinkedIn (EN)</a>
                  </div>
                )}
                <div style="margin-top:.5rem;">
                  <label class="social-status-label">Status:</label>
                  <select class="social-status-select" data-article-id={a.id} onchange={`updateSocialStatus('${a.id}', this)`}>
                    <option value="draft" selected={a.socialStatus === 'draft' || !a.socialStatus}>Draft</option>
                    <option value="approved" selected={a.socialStatus === 'approved'}>Approved</option>
                    <option value="posted" selected={a.socialStatus === 'posted'}>Posted</option>
                  </select>
                </div>
              </div>
            </details>
          </td>
        </tr>
      ) : null}
    </>
  );
}
