/** @jsxImportSource hono/jsx */
import { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import { collections } from '../lib/firestore.js';
import type { AppVariables } from '../lib/types.js';
import { LoginPage } from '../view/login.js';

const app = new Hono<{ Variables: AppVariables }>();

// GET / - Redirect logged-in users to dashboard, show login for others
app.get('/', async (c) => {
  const sessionToken = getCookie(c, 'session');
  if (sessionToken) {
    try {
      const sessionDoc = await collections.sessions.doc(sessionToken).get();
      if (sessionDoc.exists) {
        const session = sessionDoc.data();
        const expiresAt = session?.expiresAt instanceof Date
          ? session.expiresAt
          : session?.expiresAt?.toDate?.();
        if (expiresAt && expiresAt > new Date()) {
          return c.redirect('/dashboard');
        }
      }
    } catch {
      // Session check failed, serve login page
    }
  }
  return c.html(<LoginPage />);
});

export { app as loginRoutes };
