/**
 * Gemini AI client for inline article summarization.
 * Each call constructs its own client with the user-provided key.
 */
import { GoogleGenAI } from '@google/genai';
import { SUMMARIZATION_MODEL } from '@tldl/shared';

function createClient(apiKey: string): GoogleGenAI {
  if (!apiKey) {
    throw new Error('summarizeArticle requires an apiKey');
  }
  return new GoogleGenAI({ apiKey });
}

/**
 * Generate a structured summary plus 3-5 tags for an article.
 */
export async function summarizeArticle(
  apiKey: string,
  title: string,
  hostname: string,
  fullText: string
): Promise<{ summary: string; tags: string[] }> {
  const ai = createClient(apiKey);

  const prompt = `You are a professional content summarizer.

Create a structured summary of this article. The summary should be detailed enough to cover all the important points.
Additionally, determine 3-5 relevant tags for this article.

Formatting rules for the summary:
- Use markdown: ## headings, bullet points, **bold** for key terms
- Follow the original article's structure — mirror how the article itself is organized
- Include inline links where relevant (e.g. [spec name](url)) — do NOT consolidate links at the bottom
- Write in clear, informative prose
- Do NOT write in a conversational or podcast style
- Do NOT include the article title as a heading (the reader already sees the title)

Respond strictly with a JSON object in the following format:
{
  "summary": "The markdown-formatted summary here...",
  "tags": ["tag1", "tag2", "tag3"]
}

Article Title: ${title}
Source: ${hostname}

Article Content:
${fullText.substring(0, 20000)}`;

  const response = await ai.models.generateContent({
    model: SUMMARIZATION_MODEL,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
    },
  });

  const text = response.text || '{}';
  try {
    const data = JSON.parse(text);
    return {
      summary: data.summary || '',
      tags: data.tags || [],
    };
  } catch (e) {
    console.error('Failed to parse summarizeArticle JSON:', e);
    return { summary: text, tags: [] };
  }
}

/**
 * Lightweight call used by PUT /api/users/config to verify that a submitted
 * API key is valid. Throws if the key is rejected by Gemini.
 */
export async function verifyApiKey(apiKey: string): Promise<void> {
  const ai = createClient(apiKey);
  await ai.models.generateContent({
    model: SUMMARIZATION_MODEL,
    contents: 'ping',
    config: { maxOutputTokens: 1 },
  });
}
