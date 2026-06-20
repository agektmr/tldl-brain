/**
 * Lightweight markdown-to-HTML renderer for article summaries.
 * Handles: headings, bold, inline links, bullet lists, and paragraphs.
 * All text is HTML-escaped first to prevent XSS.
 */

import { escapeHtml as escapeHtmlChars } from './html-utils.js';

export function renderMarkdownSummary(markdown: string): string {
  if (!markdown) return '';

  const lines = markdown.split('\n');
  const htmlLines: string[] = [];
  let inList = false;

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();

    // Empty line — close list if open, add paragraph break
    if (line.trim() === '') {
      if (inList) {
        htmlLines.push('</ul>');
        inList = false;
      }
      continue;
    }

    // Heading: ## or ###
    const headingMatch = line.match(/^(#{2,3})\s+(.+)$/);
    if (headingMatch) {
      if (inList) {
        htmlLines.push('</ul>');
        inList = false;
      }
      const level = headingMatch[1].length === 2 ? 4 : 5; // ## → h4, ### → h5
      htmlLines.push(`<h${level}>${inlineFormat(headingMatch[2])}</h${level}>`);
      continue;
    }

    // Bullet list item: - or *
    const bulletMatch = line.match(/^\s*[-*]\s+(.+)$/);
    if (bulletMatch) {
      if (!inList) {
        htmlLines.push('<ul>');
        inList = true;
      }
      htmlLines.push(`<li>${inlineFormat(bulletMatch[1])}</li>`);
      continue;
    }

    // Regular paragraph line
    if (inList) {
      htmlLines.push('</ul>');
      inList = false;
    }
    htmlLines.push(`<p>${inlineFormat(line)}</p>`);
  }

  // Close any open list
  if (inList) {
    htmlLines.push('</ul>');
  }

  return htmlLines.join('\n');
}

/**
 * Apply inline formatting: bold, inline links, inline code
 */
function inlineFormat(text: string): string {
  let result = escapeHtmlChars(text);

  // Bold: **text** or __text__
  result = result.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  result = result.replace(/__(.+?)__/g, '<strong>$1</strong>');

  // Inline code: `code`
  result = result.replace(/`(.+?)`/g, '<code>$1</code>');

  // Links: [text](url) — URL was already escaped, unescape &amp; back for href
  result = result.replace(
    /\[([^\]]+)\]\(([^)]+)\)/g,
    (_match, linkText, url) => {
      const unescapedUrl = url.replace(/&amp;/g, '&');
      return `<a href="${unescapedUrl}" target="_blank" rel="noopener">${linkText}</a>`;
    }
  );

  return result;
}
