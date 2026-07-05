/** @jsxImportSource hono/jsx */
import type { User, WikiPage } from '@tldl/shared';
import { Layout } from './layout.js';
import { Sidebar } from './sidebar.js';
import { raw } from 'hono/html';

const TYPE_LABELS: Record<string, string> = {
  entity: 'Entities',
  concept: 'Concepts',
  comparison: 'Comparisons',
  query: 'Queries',
};

interface WikiIndexPageProps {
  user: User;
  pages: WikiPage[];
}

export function WikiIndexPage({ user, pages }: WikiIndexPageProps) {
  const byType = new Map<string, WikiPage[]>();
  for (const page of pages) {
    const list = byType.get(page.type) ?? [];
    list.push(page);
    byType.set(page.type, list);
  }

  return (
    <Layout title="Wiki - TLDL Brain" bodyClass="dashboard-body">
      <div class="dashboard-container">
        <Sidebar user={user} />
        <main class="main-content">
          <h1>🧠 Knowledge Wiki</h1>
          {pages.length === 0 && (
            <p>No wiki pages yet. Save an article and the wiki builder will start learning.</p>
          )}
          {Object.entries(TYPE_LABELS).map(([type, label]) => {
            const typePages = byType.get(type);
            if (!typePages?.length) return null;
            return (
              <section>
                <h2>
                  {label} <span class="count">({typePages.length})</span>
                </h2>
                <ul class="wiki-page-list">
                  {typePages.map((page) => (
                    <li>
                      <a href={`/wiki/${page.type}/${page.slug}`}>{page.title}</a>
                      {page.contested && <span class="badge contested">contested</span>}
                      {page.tags?.length > 0 && (
                        <span class="wiki-tags"> — {page.tags.join(', ')}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </main>
      </div>
    </Layout>
  );
}

interface WikiContentPageProps {
  user: User;
  title: string;
  type: string;
  html: string;
  meta: {
    tags: string[];
    sources: string[];
    updated?: string;
    confidence?: string;
    contested: boolean;
  };
}

export function WikiContentPage({ user, title, type, html, meta }: WikiContentPageProps) {
  return (
    <Layout title={`${title} - Wiki - TLDL Brain`} bodyClass="dashboard-body">
      <div class="dashboard-container">
        <Sidebar user={user} />
        <main class="main-content">
          <p class="breadcrumb">
            <a href="/wiki">Wiki</a> / {type}
          </p>
          <article class="wiki-page">{raw(html)}</article>
          <aside class="wiki-meta">
            {meta.updated && <p>Updated: {meta.updated}</p>}
            {meta.confidence && <p>Confidence: {meta.confidence}</p>}
            {meta.contested && <p class="badge contested">Has unresolved contradictions</p>}
            {meta.tags.length > 0 && <p>Tags: {meta.tags.join(', ')}</p>}
            {meta.sources.length > 0 && (
              <details>
                <summary>Sources ({meta.sources.length})</summary>
                <ul>
                  {meta.sources.map((s) =>
                    s.startsWith('http') ? (
                      <li>
                        <a href={s} rel="noopener noreferrer" target="_blank">
                          {s}
                        </a>
                      </li>
                    ) : (
                      <li>{s}</li>
                    )
                  )}
                </ul>
              </details>
            )}
          </aside>
        </main>
      </div>
    </Layout>
  );
}
