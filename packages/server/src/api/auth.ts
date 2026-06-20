import { Hono } from 'hono';
import { setCookie, getCookie, deleteCookie } from 'hono/cookie';
import { randomUUID } from 'crypto';
import { collections } from '../lib/firestore.js';
import { DEFAULT_PODCAST_CONFIG } from '@tldl/shared';
import type { User, Session } from '@tldl/shared';
import type { AppVariables } from '../lib/types.js';

const app = new Hono<{ Variables: AppVariables }>();

const INVITATION_CODE = process.env.INVITATION_CODE || 'tldl-beta';
const SESSION_MAX_AGE = 30 * 24 * 60 * 60; // 30 days in seconds

interface LoginRequest {
  email: string;
  rssToken: string;
}

interface SignupRequest {
  email: string;
  invitationCode: string;
}

// POST /api/auth/login - Validate credentials and issue session token
app.post('/login', async (c) => {
  const body = await c.req.json<LoginRequest>().catch(() => ({} as LoginRequest));

  if (!body.email || !body.rssToken) {
    return c.json({ error: 'email and rssToken are required' }, 400);
  }

  // Look up user by email
  const userSnapshot = await collections.users
    .where('email', '==', body.email)
    .limit(1)
    .get();

  if (userSnapshot.empty) {
    return c.json({ error: 'Invalid credentials' }, 401);
  }

  const userDoc = userSnapshot.docs[0];
  const userId = userDoc.id;

  const userData = userDoc.data() as Omit<User, 'id'>;

  // Validate rssToken matches
  if (userData.rssToken !== body.rssToken) {
    return c.json({ error: 'Invalid credentials' }, 401);
  }

  // Create session
  const sessionToken = randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_MAX_AGE * 1000);

  const session: Session = {
    sessionToken,
    userId: userId,
    createdAt: now,
    expiresAt,
  };

  await collections.sessions.doc(sessionToken).set(session);

  // Set HTTP-only cookie
  const isProduction = process.env.NODE_ENV === 'production';
  setCookie(c, 'session', sessionToken, {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'Lax',
    maxAge: SESSION_MAX_AGE,
    path: '/',
  });

  return c.json({ sessionToken });
});

// POST /api/auth/signup - Create new user with invitation code
app.post('/signup', async (c) => {
  const body = await c.req.json<SignupRequest>().catch(() => ({} as SignupRequest));

  if (!body.email || !body.invitationCode) {
    return c.json({ error: 'email and invitationCode are required' }, 400);
  }

  // Validate email format
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(body.email)) {
    return c.json({ error: 'Invalid email format' }, 400);
  }

  const email = body.email;

  // Check if email is already taken
  const existingUser = await collections.users
    .where('email', '==', email)
    .limit(1)
    .get();

  if (!existingUser.empty) {
    return c.json({ error: 'Email is already registered' }, 400);
  }

  // Validate invitation code
  if (body.invitationCode !== INVITATION_CODE) {
    return c.json({ error: 'Invalid invitation code' }, 401);
  }

  // Create new user
  const userId = randomUUID();
  const rssToken = randomUUID();
  const now = new Date();

  const user: Omit<User, 'id'> = {
    email,
    rssToken,
    podcastConfig: { ...DEFAULT_PODCAST_CONFIG },
    createdAt: now,
    updatedAt: now,
  };

  await collections.users.doc(userId).set(user);

  // Create session
  const sessionToken = randomUUID();
  const expiresAt = new Date(now.getTime() + SESSION_MAX_AGE * 1000);

  const session: Session = {
    sessionToken,
    userId,
    createdAt: now,
    expiresAt,
  };

  await collections.sessions.doc(sessionToken).set(session);

  // Set HTTP-only cookie
  const isProduction = process.env.NODE_ENV === 'production';
  setCookie(c, 'session', sessionToken, {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'Lax',
    maxAge: SESSION_MAX_AGE,
    path: '/',
  });

  // Return both session token and user credentials (user must save these!)
  return c.json({
    email,
    sessionToken,
    userId,
    rssToken,
  }, 201);
});

// POST /api/auth/logout - Delete session and clear cookie
app.post('/logout', async (c) => {
  const sessionToken = getCookie(c, 'session');

  if (sessionToken) {
    // Delete session from Firestore
    await collections.sessions.doc(sessionToken).delete();
  }

  // Clear cookie
  deleteCookie(c, 'session', { path: '/' });

  return c.json({ success: true });
});

// GET /api/auth/me - Get current user from session
app.get('/me', async (c) => {
  // Check cookie first, then Authorization header
  let sessionToken = getCookie(c, 'session');

  if (!sessionToken) {
    const authHeader = c.req.header('Authorization');
    if (authHeader?.startsWith('Bearer ')) {
      sessionToken = authHeader.substring(7);
    }
  }

  if (!sessionToken) {
    return c.json({ error: 'Not authenticated' }, 401);
  }

  // Look up session
  const sessionDoc = await collections.sessions.doc(sessionToken).get();
  if (!sessionDoc.exists) {
    return c.json({ error: 'Invalid session' }, 401);
  }

  const session = sessionDoc.data() as Session;

  // Check expiration
  const expiresAt = session.expiresAt instanceof Date
    ? session.expiresAt
    : (session.expiresAt as unknown as { toDate: () => Date }).toDate();

  if (expiresAt < new Date()) {
    await collections.sessions.doc(sessionToken).delete();
    return c.json({ error: 'Session expired' }, 401);
  }

  // Look up user
  const userDoc = await collections.users.doc(session.userId).get();
  if (!userDoc.exists) {
    return c.json({ error: 'User not found' }, 404);
  }

  const userData = userDoc.data() as Omit<User, 'id'>;

  return c.json({
    userId: session.userId,
    rssToken: userData.rssToken,
    podcastConfig: userData.podcastConfig,
    sessionToken: sessionToken,
  });
});

export { app as authRoutes };
