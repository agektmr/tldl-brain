/** @jsxImportSource hono/jsx */
import { Hono } from 'hono';
import type { AppVariables } from '../lib/types.js';
import { SignupPage } from '../view/signup.js';

const app = new Hono<{ Variables: AppVariables }>();

// GET /signup - Show signup page
app.get('/', async (c) => {
  return c.html(<SignupPage />);
});

export { app as signupRoutes };
