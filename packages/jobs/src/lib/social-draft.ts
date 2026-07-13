import { GoogleGenAI } from '@google/genai';

/**
 * Generate social post drafts (JA + EN) for an article.
 * Used by both the Brain sync processor (server) and the summarizer job.
 *
 * @param apiKey Gemini API key
 * @param title Article title
 * @param hostname Source hostname
 * @param content Article content (first 6000 chars used for prompt)
 */
export async function generateSocialDraft(
  apiKey: string,
  title: string,
  hostname: string,
  content: string
): Promise<{ ja: string; en: string }> {
  const ai = new GoogleGenAI({ apiKey });
  const prompt = `記事「${title}」（出典: ${hostname}）の内容に基づいて、Twitter/X への紹介ツイートの下書きを日本語と英語で1つずつ作成してください。

条件:
- 日本語: 簡潔な「ですます調」で140字前後。専門的かつ誇張しすぎない。
- 英語: 詳細で informative、約500字前後。具体的な数字・固有名詞・技術詳細を盛り込む。専門家向けの落ち着いたトーン。
- 絵文字は控えめ。
- URL は含めないでください。

記事の冒頭〜要約部分（最大6000字）:
${content.substring(0, 6000)}

Respond strictly with JSON:
{
  "ja": "...",
  "en": "..."
}`;
  const response = await ai.models.generateContent({
    model: 'gemini-flash-latest',
    contents: prompt,
    config: { responseMimeType: 'application/json' },
  });
  const text = response.text || '{}';
  try {
    const data = JSON.parse(text);
    return { ja: String(data.ja || ''), en: String(data.en || '') };
  } catch {
    return { ja: text, en: text };
  }
}