/**
 * Wiki page utilities: frontmatter parsing/serialization, slug normalization,
 * and wikilink extraction. Conventions: packages/jobs/assets/SCHEMA.md.
 *
 * The frontmatter parser intentionally supports only the flat subset used by
 * wiki pages (scalars, string lists, booleans) — legacy dialects included
 * (PDD: accepted on read, normalized on write).
 */

export type FrontmatterValue = string | boolean | string[];
export type Frontmatter = Record<string, FrontmatterValue>;

export interface WikiFile {
  frontmatter: Frontmatter;
  body: string;
}

/** Parse a wiki markdown file into frontmatter + body. */
export function parseWikiFile(content: string): WikiFile {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) {
    return { frontmatter: {}, body: content };
  }
  const frontmatter: Frontmatter = {};
  let currentListKey: string | null = null;

  for (const rawLine of match[1].split(/\r?\n/)) {
    const listItem = rawLine.match(/^\s+-\s*(.+)$/);
    if (listItem && currentListKey) {
      (frontmatter[currentListKey] as string[]).push(unquote(listItem[1]));
      continue;
    }
    const kv = rawLine.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!kv) continue;
    const [, key, rawValue] = kv;
    const value = rawValue.trim();
    if (value === '') {
      frontmatter[key] = [];
      currentListKey = key;
    } else {
      currentListKey = null;
      if (value === 'true') frontmatter[key] = true;
      else if (value === 'false') frontmatter[key] = false;
      else if (value.startsWith('[') && value.endsWith(']')) {
        frontmatter[key] = value
          .slice(1, -1)
          .split(',')
          .map((v) => unquote(v.trim()))
          .filter(Boolean);
      } else frontmatter[key] = unquote(value);
    }
  }
  return { frontmatter, body: content.slice(match[0].length) };
}

/** Serialize frontmatter + body back into a wiki markdown file. */
export function serializeWikiFile(file: WikiFile): string {
  const lines: string[] = ['---'];
  for (const [key, value] of Object.entries(file.frontmatter)) {
    if (Array.isArray(value)) {
      if (value.length === 0) continue;
      lines.push(`${key}:`);
      for (const item of value) lines.push(`  - ${item}`);
    } else {
      lines.push(`${key}: ${value}`);
    }
  }
  lines.push('---', '');
  return lines.join('\n') + file.body.replace(/^\n*/, '\n');
}

function unquote(value: string): string {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

/** Get a frontmatter field as a string list, accepting legacy scalar form. */
export function asList(value: FrontmatterValue | undefined): string[] {
  if (value === undefined) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === 'boolean') return [];
  return [value];
}

/**
 * Normalize an entity/concept name to a wiki key (SCHEMA.md §3):
 * lowercase ASCII kebab-case, corporate suffixes and articles dropped.
 */
export function wikiSlug(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // Strip diacritics
    .toLowerCase()
    .replace(/\b(inc|corp|llc|ltd|the)\b\.?/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
}

/** Extract outbound [[wikilink]] targets from a page body. */
export function extractWikilinks(body: string): string[] {
  const links = new Set<string>();
  for (const match of body.matchAll(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g)) {
    const target = match[1].trim();
    if (target) links.add(wikiSlug(target));
  }
  return [...links];
}
