/** @jsxImportSource hono/jsx */
import type { User } from '@tldl/shared';
import { Layout } from './layout.js';

interface AddPageProps {
  user: User;
  prefillUrl: string;
  success: boolean;
  error?: string;
}

export function AddPage({ user, prefillUrl, success, error }: AddPageProps) {
  const decodedError = error ? decodeURIComponent(error) : '';

  return (
    <Layout
      title="Add to TLDL"
      bodyClass="centered"
      scripts={['/js/common.js', '/js/add.js']}
    >
      <div class="container">
        <div style="text-align: center; margin-bottom: 2rem;">
          <h1>🎧 Add to TLDL</h1>
          <div style="display: flex; align-items: center; gap: 1rem; justify-content: center; margin-top: 0.5rem;">
            <div style="color: var(--text-muted); font-size: 0.9rem;">{user.email}</div>
            <button
              onclick="logout()"
              style="background: transparent; border: 1px solid #444; color: var(--text-muted); padding: 0.25rem 0.75rem; min-height: auto; font-size: 0.8rem; border-radius: 4px; width: auto; margin-top: 0;"
            >
              Log out
            </button>
          </div>
        </div>

        <div id="alertContainer">
          {success && <div class="alert alert-success">✓ Article added successfully!</div>}
          {decodedError && <div class="alert alert-error">✗ {decodedError}</div>}
        </div>

        <div class="card">
          <form id="addForm">
            <label for="url">Article URL</label>
            <input
              type="url"
              id="url"
              name="url"
              placeholder="https://example.com/article"
              value={prefillUrl}
              required
              autofocus
            />
            <button type="submit" id="submitBtn">Add Article</button>
          </form>
        </div>

        <div class="links">
          <a href="/dashboard">← Back to Dashboard</a>
        </div>
      </div>
    </Layout>
  );
}
