/**
 * Gemini calls for the Wiki Builder (PDD §4.2).
 *
 * Every prompt embeds SCHEMA.md so page format, tag taxonomy, and merge rules
 * stay consistent across stateless LLM calls.
 */
import { GoogleGenAI, Type } from '@google/genai';
import { loadHermesFile } from './hermes.js';
import { WIKI_MODEL } from '@tldl/shared';
import type { WikiPageType } from '@tldl/shared';

/**
 * Structured-output schema for extraction. Constraining the response to this
 * shape makes Gemini emit valid JSON (no fences, no trailing prose, no
 * mid-object truncation), which a free-form prompt does not guarantee.
 */
const EXTRACTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    entities: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          type: { type: Type.STRING },
          keyFacts: { type: Type.ARRAY, items: { type: Type.STRING } },
          related: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['name', 'type', 'keyFacts', 'related'],
        propertyOrdering: ['name', 'type', 'keyFacts', 'related'],
      },
    },
    concepts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          type: { type: Type.STRING },
          definition: { type: Type.STRING },
          keyPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
          relatedConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['name', 'type', 'definition', 'keyPoints', 'relatedConcepts'],
        propertyOrdering: ['name', 'type', 'definition', 'keyPoints', 'relatedConcepts'],
      },
    },
    summary: { type: Type.STRING },
    socialDraftJa: { type: Type.STRING },
    socialDraftEn: { type: Type.STRING },
  },
  required: ['entities', 'concepts', 'summary', 'socialDraftJa', 'socialDraftEn'],
  propertyOrdering: ['entities', 'concepts', 'summary', 'socialDraftJa', 'socialDraftEn'],
};

export interface ExtractedEntity {
  name: string;
  type: 'person' | 'company' | 'product' | 'model' | 'framework' | 'org';
  keyFacts: string[];
  related: string[];
}

export interface ExtractedConcept {
  name: string;
  type: 'technology' | 'technique' | 'standard' | 'protocol' | 'concept';
  definition: string;
  keyPoints: string[];
  relatedConcepts: string[];
}

export interface WikiExtraction {
  entities: ExtractedEntity[];
  concepts: ExtractedConcept[];
  summary: string;
  socialDraftJa: string;
  socialDraftEn: string;
}

function createClient(apiKey: string): GoogleGenAI {
  if (!apiKey) throw new Error('Gemini call requires an apiKey');
  return new GoogleGenAI({ apiKey });
}

/**
 * Parse LLM JSON defensively. Even with responseMimeType=json the model may
 * wrap output in ```json fences, append trailing prose, or get truncated at
 * the token limit. Strip fences, slice to the outermost braces, and on a
 * truncated tail retry after trimming to the last complete top-level item.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseJsonLoose(text: string): any {
  let s = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start > 0 || (end !== -1 && end < s.length - 1)) {
    s = s.slice(start, end + 1);
  }
  try {
    return JSON.parse(s);
  } catch {
    // Truncated mid-array: recover whole items by closing at the last complete one.
    const lastItem = s.lastIndexOf('}');
    if (lastItem !== -1) {
      const repaired = s.slice(0, lastItem + 1).replace(/,\s*$/, '') + ']}';
      try {
        return JSON.parse(repaired);
      } catch {
        // fall through
      }
    }
    console.error('parseJsonLoose: could not parse LLM JSON; returning empty');
    return {};
  }
}

/** Extract structured wiki data from a raw article. */
export async function extractWikiData(
  apiKey: string,
  schema: string,
  rawArticleText: string
): Promise<WikiExtraction> {
  const ai = createClient(apiKey);
  const prompt = `You are a knowledge extraction engine for a personal wiki.
The wiki's conventions (including the creation threshold) are defined here:

<SCHEMA>
${schema}
</SCHEMA>

Read the article below and produce structured wiki data.

For each entity (person, company, product, model, framework, org) that the
article SUBSTANTIALLY discusses — at least two distinct, durable facts; do NOT
include passing mentions:
- name (most common form)
- type: person | company | product | model | framework | org
- keyFacts: bullet list of durable facts (not news ephemera)
- related: names of other entities/concepts it connects to

For each concept (technology, technique, standard, protocol) the article
defines or explains:
- name
- type: technology | technique | standard | protocol | concept
- definition (1-2 sentences)
- keyPoints: bullet list
- relatedConcepts: names of related concepts

Limit the combined output to the 8 most significant entities + concepts.

Also write two social post drafts for this article, following these rules:

<SOCIAL_POST_RULES>
${loadHermesFile('Agent/Settings/Skills/social-media/social-post-queue/references/x-post-assistant-rules.md')}
</SOCIAL_POST_RULES>

Output fields:
- "socialDraftJa": Japanese post per the rules above
- "socialDraftEn": English post per the rules above, including the article URL

Article URL: ${rawArticleText.match(/^url: (.+)$/m)?.[1] ?? ''}

Article:
${rawArticleText.substring(0, 30000)}

Return JSON:
{
  "entities": [...],
  "concepts": [...],
  "summary": "One-paragraph overview of the article",
  "socialDraftJa": "Japanese social post ≤140 chars",
  "socialDraftEn": "English social post ≤280 chars with URL"
}`;

  const response = await ai.models.generateContent({
    model: WIKI_MODEL,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: EXTRACTION_SCHEMA,
      maxOutputTokens: 16384,
    },
  });

  const data = parseJsonLoose(response.text || '{}');
  return {
    entities: data.entities || [],
    concepts: data.concepts || [],
    summary: data.summary || '',
    socialDraftJa: data.socialDraftJa || '',
    socialDraftEn: data.socialDraftEn || '',
  };
}

export interface UpsertPageParams {
  pageType: WikiPageType; // 'entity' | 'concept'
  slug: string;
  name: string;
  /** Existing page content, or null to create a new page. */
  existingPage: string | null;
  /** JSON-ish description of the newly extracted information. */
  extractedInfo: string;
  sourceUrl: string;
  today: string; // YYYY-MM-DD
}

/** Merge new info into an existing page, or create a new one. Returns full markdown. */
export async function upsertWikiPage(
  apiKey: string,
  schema: string,
  params: UpsertPageParams
): Promise<string> {
  const ai = createClient(apiKey);
  const { pageType, slug, name, existingPage, extractedInfo, sourceUrl, today } = params;

  const task = existingPage
    ? `Existing wiki page for "${name}" (key: ${slug}):

<EXISTING_PAGE>
${existingPage}
</EXISTING_PAGE>

Update the page:
1. Incorporate the new facts WITHOUT losing or rewriting existing ones.
2. If new info contradicts existing content, keep both statements, each
   annotated with its date, and set "contested: true" in the frontmatter.
3. Add [[wikilinks]] for newly related pages; never remove existing links.
4. Append ${sourceUrl} to the sources list; set "updated: ${today}".
5. If the page uses a legacy frontmatter dialect, normalize it to the schema.
6. Preserve any frontmatter fields or sections you don't recognize.`
    : `Create a new wiki page for "${name}" (type: ${pageType}, key: ${slug}).
Follow the schema exactly: required frontmatter (type, key, status, tags from
the taxonomy, created: ${today}, updated: ${today}, sources including
${sourceUrl}) and the body structure for a ${pageType} page. Title the page
with "# ${name}". Add [[wikilinks]] (by key) for related pages mentioned in
the extracted info.`;

  const prompt = `You maintain a personal knowledge wiki. Its conventions:

<SCHEMA>
${schema}
</SCHEMA>

${task}

New information extracted from an article (${sourceUrl}):
${extractedInfo}

Return ONLY the complete markdown file content (frontmatter + body), no code
fences, no commentary.`;

  const response = await ai.models.generateContent({
    model: WIKI_MODEL,
    contents: prompt,
  });

  let text = (response.text || '').trim();
  // Strip accidental code fences
  text = text.replace(/^```(?:markdown|md)?\s*\n/, '').replace(/\n```\s*$/, '');
  if (!text.startsWith('---')) {
    throw new Error(`LLM returned a page without frontmatter for ${slug}`);
  }
  return text + '\n';
}

export interface BriefingPage {
  title: string;
  type: string;
  content: string; // Page body (markdown)
}

/**
 * Synthesize a daily knowledge briefing script from wiki pages updated in the
 * last 24 hours (PDD §4.3): lead story, themed groups, transitions.
 * Output contract matches generatePodcastScript: line 1 = episode title,
 * line 2 = blank, line 3+ = clean TTS-ready script.
 */
export async function generateBriefingScript(
  apiKey: string,
  pages: BriefingPage[],
  language: 'en' | 'ja' = 'en'
): Promise<{ title: string; script: string }> {
  const ai = createClient(apiKey);

  const languageInstruction =
    language === 'ja'
      ? '\nIMPORTANT: Write the ENTIRE script in Japanese. Use natural, conversational Japanese suitable for a podcast.\n'
      : '';

  const pagesBlock = pages
    .map((p) => `### ${p.title} (${p.type})\n${p.content.substring(0, 6000)}`)
    .join('\n\n');

  const prompt = `You are the host of a daily knowledge briefing podcast. Your
listener maintains a personal wiki; below are the wiki pages that were created
or updated in the last 24 hours. Your job is to narrate what the wiki LEARNED
today as one coherent story — not a list of summaries.
${languageInstruction}
Structure:
1. Opening greeting with a hook about today's overall theme (2-3 sentences)
2. Lead story: the most significant update, covered in depth
3. Group the remaining updates into themes; weave them together with natural
   transitions, and point out connections BETWEEN pages where they exist
4. Brief sign-off

OUTPUT FORMAT:
- The FIRST LINE must be the episode title — short and catchy (under 80 chars)
- The SECOND LINE must be empty
- From the THIRD LINE, the full script

CRITICAL — THE SCRIPT (from line 3) MUST BE CLEAN TEXT FOR TEXT-TO-SPEECH:
- ONLY spoken words; no markdown, no speaker labels, no stage directions
- Never read out wiki syntax like [[brackets]] or frontmatter

Updated wiki pages:
${pagesBlock}`;

  const response = await ai.models.generateContent({
    model: WIKI_MODEL,
    contents: prompt,
  });

  const text = (response.text || '').trim();
  const lines = text.split('\n');
  const title = (lines[0] || 'Daily Knowledge Briefing').trim();
  const script = lines.slice(1).join('\n').trim();
  if (!script) throw new Error('LLM returned an empty briefing script');
  return { title, script };
}

export interface SocialDrafts {
  ja: string;
  en: string;
}

const SOCIAL_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    ja: { type: Type.STRING },
    en: { type: Type.STRING },
  },
  required: ['ja', 'en'],
  propertyOrdering: ['ja', 'en'],
};

/**
 * Generate tweet-length social post drafts (JA + EN) for a single article.
 * Called once per source after wiki extraction in wikibuild.
 */
export async function generateSocialDrafts(
  apiKey: string,
  title: string,
  url: string,
  summary: string,
): Promise<SocialDrafts> {
  const ai = createClient(apiKey);
  const prompt = `You are a social media writer for a tech-savvy personal knowledge curator.

Article:
Title: ${title}
URL: ${url}
Summary: ${summary}

Write two social post drafts for this article:
- "ja": Japanese, ≤140 characters, engaging, relevant hashtags in Japanese
- "en": English, ≤280 characters, include the URL, relevant hashtags

Return JSON with "ja" and "en" fields only. Do NOT include the URL in the Japanese post.`;

  const response = await ai.models.generateContent({
    model: WIKI_MODEL,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: SOCIAL_SCHEMA,
      maxOutputTokens: 512,
    },
  });

  const data = parseJsonLoose(response.text || '{}');
  return {
    ja: data.ja || '',
    en: data.en || '',
  };
}
