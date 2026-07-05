/** @jsxImportSource hono/jsx */
import type { User, RssFeed, RssFeedEntry } from '@tldl/shared';
import { buildTranscriptSlugMap } from '@tldl/shared';
import { formatDate } from '../lib/html-utils.js';
import { Layout } from './layout.js';
import { Sidebar } from './sidebar.js';
import { ArticleRow } from './components/article-row.js';
import type { DisplayArticle } from './components/article-row.js';
import { EpisodeRow } from './components/episode-row.js';
import type { DisplayEpisode } from './components/episode-row.js';

// Re-export so the route file can use them
export type { DisplayArticle, DisplayEpisode };

interface WebhookProviderViewMeta {
  key: string;
  name: string;
  fields: Array<{ key: string; label: string; placeholder?: string }>;
}

interface DashboardPageProps {
  user: User;
  articles: DisplayArticle[];
  digests: DisplayEpisode[];
  rssFeeds: RssFeed[];
  rssFeedEntries: (RssFeedEntry & { isNew: boolean })[];
  baseUrl: string;
  favoriteArticles: DisplayArticle[];
  favoriteEpisodes: DisplayEpisode[];
  webhookProviderMeta: WebhookProviderViewMeta[];
}

export function DashboardPage({
  user,
  articles,
  digests,
  rssFeeds,
  rssFeedEntries,
  baseUrl,
  favoriteArticles,
  favoriteEpisodes,
  webhookProviderMeta,
}: DashboardPageProps) {
  const configuredProviders = user.webhookProviders || {};
  const unconfiguredProviderMeta = webhookProviderMeta.filter(
    (p) => !(p.key in configuredProviders)
  );
  const feedUrl = `${baseUrl}/feed/${user.id}.xml`;

  // Build slug map for all digests (including favorites) for correct transcript links
  // Deduplicate by id to avoid favorited episodes appearing twice
  const seen = new Set<string>();
  const allDigests = [...digests, ...favoriteEpisodes].filter(d => {
    if (seen.has(d.id)) return false;
    seen.add(d.id);
    return true;
  });
  const slugMap = buildTranscriptSlugMap(allDigests);

  return (
    <Layout title="TLDL Dashboard" bodyClass="sidebar-layout" scripts={['/js/common.js', '/js/dashboard.js']}>
      <Sidebar user={user} />

      {/* Main Content */}
      <div class="main-content">

        {!user.geminiApiKey && (
          <div class="banner banner-warn">
            <strong>Gemini API key required.</strong>{' '}
            Your articles won't be summarized and podcasts won't be generated until you configure a key.{' '}
            <a href="#section-settings">Configure now →</a>
          </div>
        )}

        {/* SECTION: Past Episodes */}
        <div id="section-episodes" class="section active episode-table-cards">
          <div class="section-title">
            <h2>Past Episodes</h2>
            <div class="header-actions">
              <button type="button" id="run-podcaster" class="btn-secondary" data-job="podcaster">Generate podcast now</button>
              <a href="/episodes" class="link-view-all">View All &rarr;</a>
            </div>
          </div>
          <div class="card">
            <div class="table-container">
              <table>
                <thead>
                  <tr><th></th><th>Title</th></tr>
                </thead>
                <tbody>
                  {digests.length > 0
                    ? digests.map((d) => <EpisodeRow episode={d} slugMap={slugMap} />)
                    : <tr><td colspan={2} class="empty-message">No episodes yet</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* SECTION: Recent Articles */}
        <div id="section-articles" class="section article-table-cards">
          <div class="section-title">
            <h2>Recent Articles</h2>
            <div class="header-actions">
              <button type="button" id="run-summarizer" class="btn-secondary" data-job="summarizer">Summarize new articles</button>
              <a href="/articles" class="link-view-all">View All &rarr;</a>
            </div>
          </div>
          <div class="card">
            <div class="table-container">
              <table>
                <thead>
                  <tr><th></th><th>Title</th><th></th></tr>
                </thead>
                <tbody>
                  {articles.length > 0
                    ? articles.map((a) => <ArticleRow article={a} />)
                    : <tr><td colspan={3} class="empty-message">No articles yet</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* SECTION: Favorites */}
        <div id="section-favorites" class="section fav-article-table-cards episode-table-cards">
          <div class="section-title">
            <h2>Favorites</h2>
          </div>

          <div class="card">
            <h3 class="mt-0">Favorite Articles</h3>
            <div class="table-container">
              <table>
                <thead>
                  <tr><th></th><th>Title</th><th></th></tr>
                </thead>
                <tbody>
                  {favoriteArticles.length > 0
                    ? favoriteArticles.map((a) => <ArticleRow article={a} />)
                    : <tr><td colspan={3} class="empty-message">No favorite articles yet</td></tr>
                  }
                </tbody>
              </table>
            </div>
            {favoriteArticles.length > 0 && (
              <div class="mt-1">
                <a href="/articles?favorites=true" class="link-view-all">View All Favorite Articles &rarr;</a>
              </div>
            )}
          </div>

          <div class="card">
            <h3 class="mt-0">Favorite Episodes</h3>
            <div class="table-container">
              <table>
                <thead>
                  <tr><th></th><th>Title</th></tr>
                </thead>
                <tbody>
                  {favoriteEpisodes.length > 0
                    ? favoriteEpisodes.map((d) => <EpisodeRow episode={d} slugMap={slugMap} />)
                    : <tr><td colspan={2} class="empty-message">No favorite episodes yet</td></tr>
                  }
                </tbody>
              </table>
            </div>
            {favoriteEpisodes.length > 0 && (
              <div class="mt-1">
                <a href="/episodes?favorites=true" class="link-view-all">View All Favorite Episodes &rarr;</a>
              </div>
            )}
          </div>
        </div>

        {/* SECTION: RSS Feed Entries */}
        <div id="section-rss" class="section">
          <div class="section-title">
            <h2>RSS Feed Entries</h2>
          </div>
          {rssFeeds.length > 0 && (
            <div class="feed-filter" id="feedFilter">
              {rssFeeds.map((f) => (
                <label class="feed-filter-item">
                  <input type="checkbox" class="feed-filter-cb" value={f.id} checked />
                  <span class="feed-filter-label">{f.title || f.url}</span>
                </label>
              ))}
            </div>
          )}
          <div class="card">
            <div class="table-container">
              <table>
                <thead>
                  <tr><th>Title</th><th>Published</th><th></th></tr>
                </thead>
                <tbody id="feedEntryTbody">
                  {rssFeedEntries.length > 0
                    ? rssFeedEntries.map((e) => (
                        <>
                          <tr class="feed-entry-row" data-feed-id={e.feedId}>
                            <td>
                              {e.isNew && <span class="badge-new">NEW</span>}
                              <a href={e.url} target="_blank">{e.title}</a>
                              <span class="article-meta">{e.feedTitle || ''}</span>
                            </td>
                            <td>{formatDate(e.publishedAt)}</td>
                            <td class="actions-cell">
                              <button class="btn-add" onclick={`addEntryToArticles('${e.id}', this)`} title="Add to summarize">&#10133;</button>
                            </td>
                          </tr>
                          {e.summary && (
                            <tr class="summary-row feed-entry-row" data-feed-id={e.feedId}>
                              <td colspan={3}>
                                <details class="summary-expand">
                                  <summary>Preview</summary>
                                  <div class="summary-content">{e.summary}</div>
                                </details>
                              </td>
                            </tr>
                          )}
                        </>
                      ))
                    : <tr><td colspan={3} class="empty-message">No feed entries yet. Subscribe to RSS feeds in Settings.</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* SECTION: Settings */}
        <div id="section-settings" class="section">
          <div class="section-title">
            <h2>Settings</h2>
          </div>

          {/* Podcast Settings */}
          <div class="card">
            <h3 class="mt-0">Podcast Settings</h3>
            <div class="config-grid">
              <div class="config-item">
                <label>Delivery Time (your local time)</label>
                <input type="time" value="" id="localTimeInput" />
                <input type="hidden" id="utcHour" value={String(user.podcastConfig.time)} />
                <small class="text-muted text-xs">UTC hour: <span id="utcDisplay">{user.podcastConfig.time}</span></small>
              </div>
              <div class="config-item">
                <label>Language</label>
                <select id="language">
                  <option value="en" selected={(user.podcastConfig.language || 'en') === 'en'}>English</option>
                  <option value="ja" selected={user.podcastConfig.language === 'ja'}>Japanese</option>
                </select>
              </div>
              <div class="config-item">
                <label>Voice</label>
                <select id="voice">
                  <option selected={user.podcastConfig.voice === 'Kore'}>Kore</option>
                  <option selected={user.podcastConfig.voice === 'Charon'}>Charon</option>
                  <option selected={user.podcastConfig.voice === 'Aoede'}>Aoede</option>
                  <option selected={user.podcastConfig.voice === 'Fenrir'}>Fenrir</option>
                  <option selected={user.podcastConfig.voice === 'Puck'}>Puck</option>
                </select>
              </div>
            </div>
            <div class="mt-2">
              <button id="saveBtn" onclick="saveSettings()">Save Settings</button>
              <span id="saveStatus" class="text-sm" style="margin-left: 1rem;"></span>
            </div>
            <div class="mt-2">
              <label class="text-muted text-sm">RSS Feed URL</label>
              <div class="input-row">
                <input type="text" value={feedUrl} readonly id="feedUrl" />
                <button onclick="navigator.clipboard.writeText(document.getElementById('feedUrl').value)">Copy</button>
              </div>
            </div>
            <div class="mt-2">
              <h4 class="mt-2 mb-1">Webhook Providers</h4>
              {Object.entries(configuredProviders).map(([key, cfg]) => {
                const meta = webhookProviderMeta.find((p) => p.key === key);
                const displayName = meta?.name || key;
                const urlId = `webhookUrl-${key}`;
                const secretId = `webhookSecret-${key}`;
                const statusId = `webhookStatus-${key}`;
                const secretConfigured = !!cfg.webhookSecret;
                return (
                  <div class="card" style="padding: 0.75rem; margin-bottom: 0.5rem;">
                    <div style="display: flex; justify-content: space-between; align-items: center;">
                      <strong>{displayName}</strong>
                      <button class="btn-small" onclick={`removeWebhookProvider('${key}')`}>Remove</button>
                    </div>
                    <div class="mt-2">
                      <label class="text-muted text-sm">Webhook URL</label>
                      <div class="input-row">
                        <input type="text" value={`${baseUrl}/api/webhooks/${key}/${user.id}`} readonly id={urlId} />
                        <button onclick={`navigator.clipboard.writeText(document.getElementById('${urlId}').value)`}>Copy</button>
                      </div>
                    </div>
                    <div class="mt-2">
                      <label class="text-muted text-sm">Signing Secret</label>
                      <div class="input-row">
                        <input type="password" value="" id={secretId} autocomplete="new-password" placeholder={secretConfigured ? 'Configured (enter new value to replace)' : 'whsec_...'} />
                      </div>
                    </div>
                    {meta?.fields.map((f) => {
                      const fieldId = `webhookField-${key}-${f.key}`;
                      const configured = !!cfg.config?.[f.key];
                      return (
                        <div class="mt-2">
                          <label class="text-muted text-sm">{f.label}</label>
                          <div class="input-row">
                            <input type="password" value="" id={fieldId} autocomplete="new-password" placeholder={configured ? 'Configured (enter new value to replace)' : (f.placeholder || '')} />
                          </div>
                        </div>
                      );
                    })}
                    <div class="mt-2">
                      <button onclick={`saveWebhookProvider('${key}')`}>Save</button>
                      <span id={statusId} class="text-sm" style="margin-left: 0.5rem;"></span>
                    </div>
                  </div>
                );
              })}
              {unconfiguredProviderMeta.length > 0 && (
                <div class="input-row mt-2">
                  <select id="webhookProviderSelect">
                    {unconfiguredProviderMeta.map((p) => (
                      <option value={p.key}>{p.name}</option>
                    ))}
                  </select>
                  <button onclick="addWebhookProvider()">Add Provider</button>
                </div>
              )}
            </div>
          </div>

          {/* RSS Feed Manager */}
          <div class="card">
            <h3 class="mt-0">RSS Feed Subscriptions</h3>
            <div class="rss-add-form">
              <input type="url" id="rssUrlInput" name="rssUrlInput" placeholder="https://example.com/feed.xml" autocomplete="off" />
              <button onclick="addRssFeed()">Add Feed</button>
            </div>
            <div id="rssAddStatus"></div>
            <div class="table-container mt-2">
              <table id="rssFeedsTable">
                <thead>
                  <tr><th>Feed</th><th>Last Fetched</th><th>Status</th><th></th></tr>
                </thead>
                <tbody>
                  {rssFeeds.length > 0
                    ? rssFeeds.map((f) => (
                        <tr data-feed-id={f.id}>
                          <td>
                            <span class="feed-title">{f.title || f.url}</span>
                            <span class="article-meta">{f.url}</span>
                          </td>
                          <td>{f.lastFetchedAt ? formatDate(f.lastFetchedAt) : 'Never'}</td>
                          <td>
                            {f.lastError
                              ? <span class="status status-failed" title={f.lastError}>Error</span>
                              : <span class="status status-summarized">OK</span>
                            }
                          </td>
                          <td class="actions-cell">
                            <button class="btn-delete" onclick={`deleteFeed('${f.id}', this)`} title="Unsubscribe">&#10005;</button>
                          </td>
                        </tr>
                      ))
                    : <tr id="noFeedsRow"><td colspan={4} class="empty-message">No RSS feeds subscribed</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </div>

          {/* Gemini API Key */}
          <div class="card">
            <h3 class="mt-0">Gemini API Key</h3>
            <p class="text-muted text-sm">
              Your key powers article summaries and podcast generation. Get one at{' '}
              <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a>.
            </p>
            <p id="gemini-key-status" class="mt-2">
              {user.geminiApiKey
                ? <span class="status-ok">Configured{user.geminiKeyValidatedAt ? <> &bull; validated <span id="gemini-key-validated">{(user.geminiKeyValidatedAt instanceof Date ? user.geminiKeyValidatedAt : new Date((user.geminiKeyValidatedAt as unknown as { toDate: () => Date }).toDate())).toISOString().split('T')[0]}</span></> : null}</span>
                : <span class="status-warn">Not configured — processing is paused</span>}
            </p>
            <div class="input-row mt-2">
              <input type="password" id="gemini-key-input" name="gemini-key-input" placeholder="AIza..." autocomplete="new-password" />
              <button type="button" id="gemini-key-toggle" class="btn-small" aria-label="Toggle visibility">Show</button>
            </div>
            <div class="mt-2">
              <button type="button" id="gemini-key-save">Save</button>
              <button type="button" id="gemini-key-remove" class="btn-small">Remove</button>
              <span id="gemini-key-feedback" class="text-sm" style="margin-left: 1rem;"></span>
            </div>
          </div>

          {/* Passkey Management */}
          <div class="card">
            <h3 class="mt-0">Security — Passkeys</h3>
            <p class="text-muted text-sm" style="margin-bottom: 1.25rem;">
              Passkeys let you sign in securely without your password.
            </p>
            <div id="passkeyList">
              <p style="color: var(--text-muted); font-size: 0.9rem;">Loading...</p>
            </div>
            <div id="passkeyMessage" class="text-sm" style="margin: 0.75rem 0;"></div>
            <div id="passkeyRegisterWrap" style="display: none;" class="mt-2">
              <button id="passkeyRegisterBtn" onclick="registerPasskey()">Add a passkey</button>
            </div>
          </div>
        </div>

      </div>

      {/* Floating Action Button */}
      <a href="/add" class="fab" title="Add Article">+</a>
    </Layout>
  );
}
