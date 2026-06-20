import type { NotificationType } from '@tldl/shared';

export interface ClassifiedGeminiError {
  type: NotificationType;
  transient: boolean;
  message: string;
}

function extractStatus(err: unknown): number | undefined {
  if (typeof err === 'object' && err !== null) {
    const anyErr = err as { status?: number; code?: number };
    if (typeof anyErr.status === 'number') return anyErr.status;
    if (typeof anyErr.code === 'number') return anyErr.code;
  }
  return undefined;
}

function extractMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  try { return JSON.stringify(err); } catch { return 'Unknown error'; }
}

export function classifyGeminiError(err: unknown): ClassifiedGeminiError {
  const status = extractStatus(err);
  const message = extractMessage(err);

  if (status === 401 || status === 403 || /API[_ ]KEY[_ ]INVALID|INVALID_ARGUMENT.*api.?key/i.test(message)) {
    return { type: 'gemini_key_invalid', transient: false, message };
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|rate.?limit|quota/i.test(message)) {
    return { type: 'quota_exceeded', transient: false, message };
  }
  if ((status !== undefined && status >= 500 && status < 600) ||
      /ETIMEDOUT|ECONNRESET|ENETUNREACH|EAI_AGAIN|fetch failed|network/i.test(message)) {
    return { type: 'generic_error', transient: true, message };
  }
  return { type: 'generic_error', transient: false, message };
}
