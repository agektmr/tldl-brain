import { describe, it, expect } from 'vitest';
import { htmlToMarkdown } from './html-to-markdown.js';

describe('htmlToMarkdown', () => {
  it('returns empty string for empty input', () => {
    expect(htmlToMarkdown('')).toBe('');
  });

  it('extracts article body and converts to Markdown, dropping nav and footer', () => {
    const html = `
      <html><body>
        <nav><a href="/home">Home</a> <a href="/about">About</a></nav>
        <article>
          <h1>Weekly Newsletter</h1>
          <p>Welcome to this week's <strong>issue</strong>.</p>
          <h2>Top Story</h2>
          <p>Check out <a href="https://example.com/story">this story</a>.</p>
          <ul>
            <li>First item</li>
            <li>Second item</li>
          </ul>
        </article>
        <footer>
          <a href="https://example.com/unsub">Unsubscribe</a>
          <img src="https://tracker.example.com/pixel.gif" width="1" height="1" />
        </footer>
      </body></html>
    `;

    const md = htmlToMarkdown(html);

    expect(md).toContain('Weekly Newsletter');
    expect(md).toContain('Top Story');
    expect(md).toContain('[this story](https://example.com/story)');
    expect(md).toContain('First item');
    expect(md).toContain('Second item');
    expect(md).not.toContain('Unsubscribe');
    expect(md).not.toContain('pixel.gif');
    expect(md).not.toMatch(/Home[\s\S]*About/);
  });

  it('falls back to converting the whole HTML when Readability cannot extract', () => {
    const html = '<div><p>Hello <em>world</em>.</p></div>';
    const md = htmlToMarkdown(html);
    expect(md).toContain('Hello');
    expect(md).toContain('world');
    expect(md.length).toBeGreaterThan(0);
  });

  it('does not throw on malformed HTML', () => {
    expect(() => htmlToMarkdown('<p>unclosed <strong>tag')).not.toThrow();
  });
});
