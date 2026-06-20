import { describe, it, expect } from 'vitest';
import {
  parseWikiFile,
  serializeWikiFile,
  asList,
  wikiSlug,
  extractWikilinks,
} from './wiki-utils.js';

describe('parseWikiFile', () => {
  it('parses scalars, lists, and booleans', () => {
    const { frontmatter, body } = parseWikiFile(
      [
        '---',
        'type: entity',
        'key: openai',
        'status: active',
        'contested: true',
        'tags:',
        '  - ai-researcher',
        '  - llm',
        'sources:',
        '  - https://example.com/a',
        '---',
        '',
        '# OpenAI',
        '',
        'Body text.',
      ].join('\n')
    );
    expect(frontmatter.type).toBe('entity');
    expect(frontmatter.key).toBe('openai');
    expect(frontmatter.contested).toBe(true);
    expect(frontmatter.tags).toEqual(['ai-researcher', 'llm']);
    expect(frontmatter.sources).toEqual(['https://example.com/a']);
    expect(body).toContain('# OpenAI');
  });

  it('parses the legacy scalar source dialect', () => {
    const { frontmatter } = parseWikiFile(
      ['---', 'type: concept', 'source: https://example.com/b', '---', '', '# X'].join('\n')
    );
    expect(asList(frontmatter.source)).toEqual(['https://example.com/b']);
  });

  it('handles files without frontmatter', () => {
    const { frontmatter, body } = parseWikiFile('# Just a title\n');
    expect(frontmatter).toEqual({});
    expect(body).toBe('# Just a title\n');
  });

  it('parses inline list syntax', () => {
    const { frontmatter } = parseWikiFile(
      ['---', 'aliases: [open-ai, openai-inc]', '---', 'body'].join('\n')
    );
    expect(frontmatter.aliases).toEqual(['open-ai', 'openai-inc']);
  });
});

describe('serializeWikiFile', () => {
  it('round-trips parse → serialize → parse', () => {
    const original = {
      frontmatter: {
        type: 'entity',
        key: 'openai',
        status: 'active',
        tags: ['llm'],
        created: '2026-06-11',
        updated: '2026-06-11',
        sources: ['https://example.com/a'],
        contested: false,
      },
      body: '\n# OpenAI\n\nBody.\n',
    };
    const text = serializeWikiFile(original);
    const reparsed = parseWikiFile(text);
    expect(reparsed.frontmatter).toEqual(original.frontmatter);
    expect(reparsed.body.trim()).toBe(original.body.trim());
  });

  it('omits empty lists', () => {
    const text = serializeWikiFile({ frontmatter: { type: 'entity', tags: [] }, body: 'x' });
    expect(text).not.toContain('tags');
  });
});

describe('wikiSlug', () => {
  it('kebab-cases names', () => {
    expect(wikiSlug('Sam Altman')).toBe('sam-altman');
    expect(wikiSlug('Transformer Architecture')).toBe('transformer-architecture');
  });

  it('drops corporate suffixes and articles', () => {
    expect(wikiSlug('OpenAI Inc.')).toBe('openai');
    expect(wikiSlug('The Linux Foundation')).toBe('linux-foundation');
  });

  it('normalizes punctuation and diacritics', () => {
    expect(wikiSlug('GPT-4o')).toBe('gpt-4o');
    expect(wikiSlug('Café Federación')).toBe('cafe-federacion');
  });
});

describe('extractWikilinks', () => {
  it('extracts and normalizes link targets', () => {
    const body = 'See [[OpenAI]] and [[sam-altman|Sam]] plus [[GPT-4o]] again [[openai]].';
    expect(extractWikilinks(body)).toEqual(['openai', 'sam-altman', 'gpt-4o']);
  });

  it('returns empty for no links', () => {
    expect(extractWikilinks('plain text')).toEqual([]);
  });
});
