/** @jsxImportSource hono/jsx */
import { raw } from 'hono/html';
import type { DailyDigest, Article, User } from '@tldl/shared';
import { escapeHtml, formatDate } from '../lib/html-utils.js';
import { Layout } from './layout.js';

interface TranscriptArticle extends Article {
  isFavorite: boolean;
  isAddedToday: boolean;
}

interface TranscriptPageProps {
  user: User;
  digest: DailyDigest & { isFavorite: boolean };
  articles: TranscriptArticle[];
}

function ArticleCard({ a }: { a: TranscriptArticle }) {
  const linkUrl = a.summaryUrl || a.url;
  const linkLabel = a.summaryUrl ? 'View summary →' : 'View original →';
  const favClass = `btn-fav-article${a.isFavorite ? ' active' : ''}`;

  return (
    <div class="article-card" data-article-id={a.id}>
      <h3>
        <button
          class={favClass}
          onclick={`toggleFavoriteArticle('${a.id}', this)`}
          title="Favorite"
        >
          ★
        </button>
        <a href={linkUrl} target="_blank">
          {a.title}
        </a>
        {!a.isAddedToday && (
          <button
            class="btn-add"
            onclick={`readdArticle('${a.id}', this)`}
            title="Add to upcoming podcast"
          >
            ➕
          </button>
        )}
      </h3>
      <p class="source">
        {a.hostname} ·{' '}
        <a href={linkUrl} target="_blank">
          {linkLabel}
        </a>
      </p>
    </div>
  );
}

export function TranscriptPage({ user, digest, articles }: TranscriptPageProps) {
  const title = digest.title
    ? `${digest.title} - ${digest.date}`
    : `Your Daily Digest - ${digest.date}`;

  const favBtnClass = `btn-fav${digest.isFavorite ? ' active' : ''}`;

  const scriptParagraphs = digest.script
    .split(/\n\n+/)
    .filter((p) => p.trim())
    .map((p, i) => (
      <p class="script-para" data-index={String(i)}>
        {raw(escapeHtml(p.trim()).replace(/\n/g, '<br>'))}
      </p>
    ));

  return (
    <Layout
      title={title}
      bodyClass="transcript-page"
      scripts={['/js/common.js', '/js/transcript.js']}
    >
      <div
        style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 1rem;"
      >
        <a href="/dashboard" class="back-link" style="margin-bottom: 0;">
          ← Back to Dashboard
        </a>
        <div style="text-align: right;">
          <div style="color: var(--text-muted); font-size: 0.85rem;">{user.email}</div>
          <button
            onclick="logout()"
            style="background: transparent; border: 1px solid #444; color: var(--text-muted); padding: 0.2rem 0.5rem; min-height: auto; font-size: 0.75rem; border-radius: 4px; margin-top: 0.25rem; cursor: pointer;"
          >
            Log off
          </button>
        </div>
      </div>

      <header>
        <h1>
          🎧 {digest.title || 'Your Daily Digest'}{' '}
          <button
            class={favBtnClass}
            onclick={`toggleFavoriteEpisode('${digest.id}', this)`}
            title="Favorite"
          >
            ★
          </button>
        </h1>
        <p class="date">
          {formatDate(digest.date, {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          })}
        </p>
      </header>

      <div class="floating-player">
        <audio id="podcast-audio" src={digest.audioUrl} preload="metadata"></audio>
        <div class="player-progress">
          <input
            type="range"
            id="player-seek"
            class="player-seek"
            min="0"
            max="100"
            value="0"
            step="0.1"
          />
        </div>
        <div class="player-controls">
          <span class="player-time" id="player-time">
            0:00 / 0:00
          </span>
          <div class="player-buttons">
            <button class="player-btn player-btn-skip" id="player-back" title="Back 10s">
              {raw(
                '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 4v6h6"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/><text x="12" y="16" text-anchor="middle" fill="currentColor" stroke="none" font-size="8" font-weight="bold">10</text></svg>',
              )}
            </button>
            <button class="player-btn player-btn-play" id="player-play" title="Play">
              {raw(
                '<svg id="icon-play" width="32" height="32" viewBox="0 0 24 24" fill="currentColor"><polygon points="7,3 21,12 7,21"/></svg>',
              )}
              {raw(
                '<svg id="icon-pause" width="32" height="32" viewBox="0 0 24 24" fill="currentColor" style="display:none"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>',
              )}
            </button>
            <button class="player-btn player-btn-skip" id="player-forward" title="Forward 30s">
              {raw(
                '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 4v6h-6"/><path d="M20.49 15a9 9 0 1 1-2.13-9.36L23 10"/><text x="12" y="16" text-anchor="middle" fill="currentColor" stroke="none" font-size="8" font-weight="bold">30</text></svg>',
              )}
            </button>
          </div>
          <button class="player-btn player-btn-speed" id="player-speed" title="Playback speed">
            1.0x
          </button>
        </div>
      </div>

      <h2>Articles ({articles.length})</h2>
      {articles.map((a) => (
        <ArticleCard key={a.id} a={a} />
      ))}

      <h2>Podcast Script</h2>
      <div class="script-block" id="script-block">
        {scriptParagraphs}
      </div>
      <script type="application/json" id="lrc-data">
        {raw(digest.lrc || '[]')}
      </script>
    </Layout>
  );
}
