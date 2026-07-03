import { GoogleGenAI } from '@google/genai';
import {
  SUMMARIZATION_MODEL,
  SCRIPTING_MODEL,
  TTS_MODEL,
  TARGET_SUMMARY_WORDS,
  TARGET_SCRIPT_WORDS_PER_ARTICLE,
  MAX_TTS_CHUNK_BYTES,
  LANGUAGE_TTS_CONFIG,
} from '@tldl/shared';
import { createRequire } from 'module';
import type { LanguageOption } from '@tldl/shared';
const require = createRequire(import.meta.url);

if (typeof globalThis !== 'undefined') {
  (globalThis as any).MPEGMode = require('lamejs/src/js/MPEGMode.js');
  (globalThis as any).Lame = require('lamejs/src/js/Lame.js');
  (globalThis as any).BitStream = require('lamejs/src/js/BitStream.js');
}

const lamejs = require('lamejs');

function createClient(apiKey: string): GoogleGenAI {
  if (!apiKey) throw new Error('Gemini call requires an apiKey');
  console.log('[DEBUG] createClient called with apiKey length:', apiKey.length);
  return new GoogleGenAI({ apiKey });
}

/**
 * Summarize an article - generates a structured summary with markdown formatting.
 * The summary mirrors the original article's structure and includes inline links.
 */
export async function summarizeArticle(
  apiKey: string,
  title: string,
  hostname: string,
  fullText: string
): Promise<{ summary: string; tags: string[] }> {
  const ai = createClient(apiKey);
  const prompt = `You are a professional content summarizer.

Create a structured summary of this article between ${TARGET_SUMMARY_WORDS.min} and ${TARGET_SUMMARY_WORDS.max} words. The summary should be detailed enough to cover all the important points.
Additionally, determine 3-5 relevant tags for this article. Tags must always be in English, regardless of the article's language.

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
      responseMimeType: "application/json",
    }
  });

  const text = response.text || '{}';
  try {
    const data = JSON.parse(text);
    return {
      summary: data.summary || '',
      tags: data.tags || []
    };
  } catch (e) {
    console.error('Failed to parse summarizeArticle JSON:', e);
    // Fallback: assume the model just returned the summary if JSON parsing fails
    return { summary: text, tags: [] };
  }
}

/**
 * Generate podcast script from summaries - produces clean TTS-ready output
 * Each article takes about 4-5 minutes to cover
 */
export async function generatePodcastScript(
  apiKey: string,
  summaries: Array<{ title: string; hostname: string; summary: string }>,
  language: LanguageOption = 'en'
): Promise<{ title: string; script: string }> {
  const ai = createClient(apiKey);
  const articleCount = summaries.length;
  const wordsPerArticle = TARGET_SCRIPT_WORDS_PER_ARTICLE;
  const totalMinWords = wordsPerArticle.min * articleCount + 100; // +100 for intro/outro
  const totalMaxWords = wordsPerArticle.max * articleCount + 150;

  const minutesPerArticle = Math.round(wordsPerArticle.min / 150 * 10) / 10;
  const totalMinutes = Math.round(totalMinWords / 150 * 10) / 10;

  const languageInstruction = language === 'ja'
    ? '\nIMPORTANT: Write the ENTIRE script in Japanese. Use natural, conversational Japanese suitable for a podcast.\n'
    : '';

  const scriptPrompt = `You are the host of "Your Daily Digest", a personalized news podcast.

Create a podcast script of ${totalMinWords}-${totalMaxWords} words total (about ${totalMinutes} minutes).
Each article should get ${wordsPerArticle.min}-${wordsPerArticle.max} words of coverage (${minutesPerArticle} minutes each).
${languageInstruction}
OUTPUT FORMAT:
- The FIRST LINE must be the episode title — a short, catchy title (under 80 characters) that captures the theme of today's articles
- The SECOND LINE must be empty (blank line)
- Starting from the THIRD LINE, write the full podcast script

CRITICAL - THE SCRIPT (from line 3 onward) MUST BE CLEAN TEXT FOR TEXT-TO-SPEECH:
- Write ONLY the spoken words, nothing else
- NO asterisks, NO "Host:", NO speaker labels
- NO stage directions like "(pause)" or "(music plays)"
- NO markdown formatting
- Just plain spoken text

NOTE: The article summaries below are structured with markdown headings, bullet points, and inline links.
Extract all the key information from these structured summaries and present it naturally as spoken content.

Structure:
1. Engaging opening greeting (2-3 sentences)
2. Detailed coverage of each article:
   - Introduce the topic and source
   - Explain the main findings in depth
   - Provide relevant context and background
   - Discuss implications or why it matters
   - Brief transition to next article
3. Warm sign-off with call to action

Style:
- Conversational and engaging, like explaining to a smart friend
- Use natural transitions between articles
- Be thorough but not repetitive
- Keep the listener engaged with varied pacing

Articles to cover:
${summaries.map((s, i) => `${i + 1}. "${s.title}" (${s.hostname})\n${s.summary}`).join('\n\n')}

Write the full script now - ONLY the spoken words:`;

  const scriptResponse = await ai.models.generateContent({
    model: SCRIPTING_MODEL,
    contents: scriptPrompt,
  });

  // Parse title from first line, script from the rest
  const rawText = scriptResponse.text || '';
  const lines = rawText.split('\n');
  const title = lines[0].trim();
  const script = lines.slice(1).join('\n').trim();

  return {
    title: cleanScriptForTTS(title),
    script: cleanScriptForTTS(script),
  };
}

/**
 * Clean script text for TTS by removing any markup that might have slipped through
 */
function cleanScriptForTTS(script: string): string {
  return script
    // Remove asterisks (bold/italic markdown)
    .replace(/\*+/g, '')
    // Remove "Host:" or similar speaker labels
    .replace(/^(Host|Speaker|Narrator)\s*:\s*/gim, '')
    // Remove stage directions in parentheses like (pause), (music plays)
    .replace(/\([^)]*\)/g, '')
    // Remove stage directions in brackets like [pause], [music]
    .replace(/\[[^\]]*\]/g, '')
    // Clean up multiple spaces
    .replace(/  +/g, ' ')
    // Clean up multiple newlines
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Generate show notes from article data (title, link, summary)
 */
export function generateShowNotes(
  articles: Array<{ title: string; url: string; hostname: string; summary?: string }>,
  language: LanguageOption = 'en'
): string {
  const header = language === 'ja' ? '📰 このエピソードの記事:\n' : '📰 Articles in this episode:\n';
  const lines = [header];

  for (const article of articles) {
    lines.push(`• ${article.title}`);
    lines.push(`  ${article.url}`);
    if (article.summary) {
      lines.push(`  ${article.summary}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

// Max bytes per TTS request
const MAX_TTS_BYTES = MAX_TTS_CHUNK_BYTES;

/**
 * Find the maximum number of characters from the start of `text`
 * whose UTF-8 byte length is at most `maxBytes`.
 */
function maxCharsFittingBytes(text: string, maxBytes: number): number {
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >>> 1;
    if (Buffer.byteLength(text.substring(0, mid), 'utf8') <= maxBytes) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo;
}

/**
 * Split text into chunks that fit within TTS byte limit.
 * Tries to split on sentence boundaries for natural speech.
 * Supports both English (.!? followed by space) and Japanese (。？！) punctuation.
 */
export function splitTextIntoChunks(text: string, maxBytes: number): string[] {
  const chunks: string[] = [];
  let remaining = text;

  while (remaining.length > 0) {
    if (Buffer.byteLength(remaining, 'utf8') <= maxBytes) {
      chunks.push(remaining);
      break;
    }

    // Find the character count that fits within the byte limit
    const maxChars = maxCharsFittingBytes(remaining, maxBytes);
    const portion = remaining.substring(0, maxChars);
    let splitIndex = maxChars;
    const minSplitIndex = Math.floor(maxChars * 0.3);

    // Look for sentence endings: English (.!? followed by whitespace) or Japanese (。？！)
    const sentenceEndRegex = /[.!?]\s|[。？！]/g;
    let bestEnd = -1;
    let bestEndLength = 0;
    let match;
    while ((match = sentenceEndRegex.exec(portion)) !== null) {
      bestEnd = match.index;
      bestEndLength = match[0].length;
    }

    if (bestEnd > minSplitIndex) {
      // Found a good sentence boundary
      splitIndex = bestEnd + bestEndLength;
    } else {
      // Fallback 1: split on clause boundary — English (, + space) or Japanese (、)
      const clauseRegex = /,\s|、/g;
      let clauseEnd = -1;
      let clauseEndLength = 0;
      while ((match = clauseRegex.exec(portion)) !== null) {
        clauseEnd = match.index;
        clauseEndLength = match[0].length;
      }
      if (clauseEnd > minSplitIndex) {
        splitIndex = clauseEnd + clauseEndLength;
      } else {
        // Fallback 2: split on last space
        const lastSpace = portion.lastIndexOf(' ');
        if (lastSpace > minSplitIndex) {
          splitIndex = lastSpace + 1;
        }
      }
    }

    chunks.push(remaining.substring(0, splitIndex).trim());
    remaining = remaining.substring(splitIndex).trim();
  }

  return chunks;
}


/**
 * Split text into chunks at paragraph boundaries for TTS.
 * Merges consecutive paragraphs into a single chunk as long as they
 * fit within maxBytes. Oversized paragraphs are sub-split at sentence boundaries.
 */
export function splitTextIntoParagraphChunks(text: string, maxBytes: number): string[] {
  const paragraphs = text.split(/\n\n+/).map(p => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = '';

  for (const para of paragraphs) {
    const paraBytes = Buffer.byteLength(para, 'utf8');

    if (paraBytes > maxBytes) {
      // Flush accumulated text first
      if (current) {
        chunks.push(current);
        current = '';
      }
      // Sub-split oversized paragraph at sentence boundaries
      chunks.push(...splitTextIntoChunks(para, maxBytes));
      continue;
    }

    const merged = current ? current + '\n\n' + para : para;
    if (Buffer.byteLength(merged, 'utf8') <= maxBytes) {
      current = merged;
    } else {
      // Current chunk is full, start a new one
      chunks.push(current);
      current = para;
    }
  }

  if (current) {
    chunks.push(current);
  }

  return chunks;
}

// PCM format: 24kHz sample rate, 16-bit (2 bytes per sample), mono
const PCM_BYTES_PER_SECOND = 24000 * 2;

/**
 * Generate LRC timing data for paragraph-level sync.
 * Uses per-chunk PCM durations for accurate chunk-boundary timing,
 * then estimates within-chunk paragraph boundaries proportionally by word/char count.
 * Returns a JSON string of start times in seconds.
 */
export function generateLrc(script: string, chunkDurations: number[], language: LanguageOption = 'en'): string {
  const chunks = splitTextIntoParagraphChunks(script, MAX_TTS_BYTES);
  const startTimes: number[] = [];
  let chunkStartTime = 0;

  for (let ci = 0; ci < chunks.length; ci++) {
    const chunkDuration = chunkDurations[ci] || 0;
    // Each chunk may contain multiple paragraphs joined by \n\n
    const chunkParas = chunks[ci].split(/\n\n+/).filter(p => p.trim());

    const weights = chunkParas.map(p => {
      const trimmed = p.trim();
      return language === 'ja' ? trimmed.length : trimmed.split(/\s+/).length;
    });
    const totalWeight = weights.reduce((s, w) => s + w, 0);

    let cumWeight = 0;
    for (const w of weights) {
      const paraStart = totalWeight > 0
        ? chunkStartTime + (cumWeight / totalWeight) * chunkDuration
        : chunkStartTime;
      startTimes.push(Math.round(paraStart * 100) / 100);
      cumWeight += w;
    }

    chunkStartTime += chunkDuration;
  }

  return JSON.stringify(startTimes);
}

/**
 * Generate audio from script using Gemini TTS model
 * Splits long scripts into paragraph-aligned chunks (with a relaxed 4000 byte API limit)
 * Returns the MP3 buffer and per-chunk durations (in seconds) for LRC generation.
 */
export async function generateAudio(apiKey: string, script: string, language: LanguageOption = 'en'): Promise<{ buffer: Buffer; chunkDurations: number[] }> {
  const ai = createClient(apiKey);
  const chunks = splitTextIntoParagraphChunks(script, MAX_TTS_BYTES);
  console.log(`   🔊 Script split into ${chunks.length} chunks`);

  const ttsConfig = LANGUAGE_TTS_CONFIG[language];
  const audioBuffers: Buffer[] = [];

  for (let i = 0; i < chunks.length; i++) {
    console.log(`   🔊 Generating audio chunk ${i + 1}/${chunks.length} (${Buffer.byteLength(chunks[i], 'utf8')} bytes)`);

    const response = await ai.models.generateContent({
      model: TTS_MODEL,
      contents: chunks[i],
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: ttsConfig.voiceName,
            }
          }
        }
      }
    });

    const audioData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!audioData) {
      throw new Error(`No audio content in response for chunk ${i + 1}`);
    }

    audioBuffers.push(Buffer.from(audioData, 'base64'));
  }

  // Calculate per-chunk durations from PCM sizes
  const chunkDurations = audioBuffers.map(buf => buf.length / PCM_BYTES_PER_SECOND);

  // Concatenate all generic PCM audio buffers
  const pcmBuffer = Buffer.concat(audioBuffers);

  // Convert 16-bit PCM Buffer to Int16Array for lamejs
  const samples = new Int16Array(pcmBuffer.buffer, pcmBuffer.byteOffset, pcmBuffer.length / 2);

  // Initialize lamejs MP3 encoder: 1 channel, 24kHz, 128kbps (standard podcast quality)
  const encoder = new lamejs.Mp3Encoder(1, 24000, 128);
  const mp3Data: Buffer[] = [];

  // Encode in chunks of 1152 samples
  const sampleBlockSize = 1152;
  for (let i = 0; i < samples.length; i += sampleBlockSize) {
    const sampleChunk = samples.subarray(i, i + sampleBlockSize);
    const mp3buf = encoder.encodeBuffer(sampleChunk);
    if (mp3buf.length > 0) {
      mp3Data.push(Buffer.from(mp3buf));
    }
  }

  const flushBuf = encoder.flush();
  if (flushBuf.length > 0) {
    mp3Data.push(Buffer.from(flushBuf));
  }

  const finalBuffer = Buffer.concat(mp3Data);

  console.log(`   🔊 Total audio size: ${finalBuffer.length} bytes`);

  return { buffer: finalBuffer, chunkDurations };
}
