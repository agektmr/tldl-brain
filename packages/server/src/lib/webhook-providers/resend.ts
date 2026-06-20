import { randomUUID } from 'crypto';
import type { Context } from 'hono';
import { hashUrl } from '@tldl/shared';
import type { Article, UserArticle } from '@tldl/shared';
import { collections } from '../firestore.js';
import { htmlToMarkdown } from '../html-to-markdown.js';
import type { AppVariables } from '../types.js';

type AppContext = Context<{ Variables: AppVariables }>;

export async function handleResendWebhook(
  c: AppContext,
  userId: string,
  payload: Record<string, unknown>
): Promise<Response> {
  const eventType = payload.type as string;
  console.log('[webhook/resend] received', { userId, eventType });

  if (eventType !== 'email.received') {
    console.log('[webhook/resend] ignored: unhandled_event', eventType);
    return c.json({ status: 'ignored', reason: 'unhandled_event' }, 200);
  }

  const data = payload.data as Record<string, unknown> | undefined;
  if (!data) {
    console.log('[webhook/resend] ignored: no_data');
    return c.json({ status: 'ignored', reason: 'no_data' }, 200);
  }

  const subject = (data.subject as string) || 'Untitled Email';
  const from = data.from as string | undefined;
  const emailId = data.email_id as string | undefined;
  const svixId = c.req.header('svix-id') || randomUUID();

  if (!emailId) {
    console.log('[webhook/resend] ignored: no_email_id');
    return c.json({ status: 'ignored', reason: 'no_email_id' }, 200);
  }

  const userDoc = await collections.users.doc(userId).get();
  const userData = userDoc.data() || {};
  const resendApiKey =
    (userData.webhookProviders as Record<string, { config?: Record<string, string> }> | undefined)
      ?.resend?.config?.apiKey ||
    (userData.resendApiKey as string | undefined);
  if (!resendApiKey) {
    console.log('[webhook/resend] ignored: no_resend_api_key', { userId });
    return c.json({ status: 'ignored', reason: 'no_resend_api_key' }, 200);
  }

  let textBody: string | undefined;
  let htmlBody: string | undefined;
  try {
    const res = await fetch(`https://api.resend.com/emails/receiving/${emailId}`, {
      headers: { Authorization: `Bearer ${resendApiKey}` },
    });
    if (!res.ok) {
      console.log('[webhook/resend] fetch failed', { emailId, status: res.status });
      return c.json({ status: 'ignored', reason: 'resend_fetch_failed' }, 200);
    }
    const full = (await res.json()) as Record<string, unknown>;
    textBody = full.text as string | undefined;
    htmlBody = full.html as string | undefined;
    console.log('[webhook/resend] fetch OK', { emailId, hasText: !!textBody, hasHtml: !!htmlBody });
  } catch (err) {
    console.log('[webhook/resend] fetch error', { emailId, err: (err as Error)?.message });
    return c.json({ status: 'ignored', reason: 'resend_fetch_error' }, 200);
  }

  let markdown = '';
  try {
    if (htmlBody) {
      markdown = htmlToMarkdown(htmlBody);
    }
    if (!markdown && textBody) {
      markdown = textBody;
    }
  } catch (err) {
    console.log('[webhook/resend] conversion failed', {
      emailId,
      err: (err as Error)?.message,
    });
    return c.json({ status: 'ignored', reason: 'conversion_failed' }, 200);
  }

  if (!markdown) {
    console.log('[webhook/resend] ignored: empty_body', {
      hasText: !!textBody,
      hasHtml: !!htmlBody,
    });
    return c.json({ status: 'ignored', reason: 'empty_body' }, 200);
  }

  const senderDomain = from
    ? (from.match(/@([^\s>]+)/)?.[1] || 'email')
    : 'email';

  const now = new Date();
  const syntheticUrl = `email://${svixId}`;
  const urlHash = hashUrl(syntheticUrl);
  const articleId = randomUUID();

  const newArticle: Omit<Article, 'id'> = {
    url: syntheticUrl,
    canonicalUrl: syntheticUrl,
    urlHash,
    title: subject,
    hostname: senderDomain,
    fullText: markdown,
    status: 'pending',
    addedAt: now,
  };
  await collections.articles.doc(articleId).set(newArticle);

  const userArticleId = randomUUID();
  const userArticle: Omit<UserArticle, 'id'> = {
    userId,
    articleId,
    status: 'pending',
    addedAt: now,
  };
  await collections.userArticles.doc(userArticleId).set(userArticle);

  return c.json({ status: 'processed', articleId }, 200);
}
