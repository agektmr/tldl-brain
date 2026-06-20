import { Context, Next } from 'hono';
import { getCookie } from 'hono/cookie';
import { collections } from './firestore.js';
import type { AppVariables } from './types.js';
import type { Session } from '@tldl/shared';

type AppContext = Context<{ Variables: AppVariables }>;

/**
 * Auth middleware that validates session token (from cookie or Bearer header)
 * and attaches user to context. Falls back to rssToken-based auth for backward compatibility.
 * For browser page navigations (Accept: text/html), redirects to login on auth failure.
 */
export async function authMiddleware(c: AppContext, next: Next): Promise<Response | void> {
  // Helper: return 401 JSON or redirect to login for browser navigations
  const acceptHeader = c.req.header('Accept') || '';
  const wantsHtml = acceptHeader.includes('text/html') && !acceptHeader.includes('application/json');
  function unauthorized(message: string): Response {
    if (wantsHtml) {
      return c.redirect('/');
    }
    return c.json({ error: message }, 401);
  }

  // Try session token first (cookie or Authorization header)
  let sessionToken = getCookie(c, 'session');

  const authHeader = c.req.header('Authorization');
  if (!sessionToken && authHeader?.startsWith('Bearer ')) {
    const token = authHeader.substring(7);

    // Try to look up as session token first
    const sessionDoc = await collections.sessions.doc(token).get();
    if (sessionDoc.exists) {
      sessionToken = token;
    } else {
      // Fall back to rssToken-based auth for backward compatibility
      const userSnapshot = await collections.users
        .where('rssToken', '==', token)
        .limit(1)
        .get();

      if (userSnapshot.empty) {
        return unauthorized('Invalid token');
      }

      const userDoc = userSnapshot.docs[0];
      c.set('userId', userDoc.id);
      c.set('user', { id: userDoc.id, ...userDoc.data() } as AppVariables['user']);
      c.set('rssToken', token);

      await next();
      return;
    }
  }

  if (!sessionToken) {
    return unauthorized('Missing or invalid Authorization header');
  }

  // Look up session
  const sessionDoc = await collections.sessions.doc(sessionToken).get();
  if (!sessionDoc.exists) {
    return unauthorized('Invalid session');
  }

  const session = sessionDoc.data() as Session;

  // Check expiration
  const expiresAt = session.expiresAt instanceof Date
    ? session.expiresAt
    : (session.expiresAt as unknown as { toDate: () => Date }).toDate();

  if (expiresAt < new Date()) {
    await collections.sessions.doc(sessionToken).delete();
    return unauthorized('Session expired');
  }

  // Look up user
  const userDoc = await collections.users.doc(session.userId).get();
  if (!userDoc.exists) {
    return c.json({ error: 'User not found' }, 404);
  }

  const userData = userDoc.data();
  c.set('userId', session.userId);
  c.set('user', { id: session.userId, ...userData } as AppVariables['user']);
  c.set('rssToken', userData?.rssToken);

  await next();
}


/**
 * Extract user ID from URL token (for feed, dashboard, transcript routes)
 */
export async function tokenInUrlMiddleware(c: AppContext, next: Next): Promise<Response | void> {
  const rssToken = c.req.param('rssToken');

  if (!rssToken) {
    return c.json({ error: 'Missing token in URL' }, 400);
  }

  const userSnapshot = await collections.users
    .where('rssToken', '==', rssToken)
    .limit(1)
    .get();

  if (userSnapshot.empty) {
    // Return HTML error page for better UX in browser
    const tokenPreview = rssToken.length > 8 ? `${rssToken.substring(0, 8)}...` : rssToken;
    const html = `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Invalid Token</title>
<link rel="stylesheet" href="/app.css">
</head><body class="centered">
<h1>❌ Invalid Token</h1>
<p class="tagline">Token "${tokenPreview}" not found</p>
<div class="container"><div class="card">
<p>This could mean:</p>
<ul style="text-align:left;margin:1rem 0;padding-left:1.5rem;">
<li>You haven't created an account yet</li>
<li>The token in the URL is incorrect</li>
<li>You need to reinstall the app from your add page</li>
</ul>
<a href="/" class="btn">Go to Homepage</a>
</div></div>
</body></html>`;
    return c.html(html, 404);
  }

  const userDoc = userSnapshot.docs[0];
  c.set('userId', userDoc.id);
  c.set('user', { id: userDoc.id, ...userDoc.data() } as AppVariables['user']);
  c.set('rssToken', rssToken);

  await next();
}
