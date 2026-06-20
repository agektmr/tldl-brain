import { Hono } from 'hono';
import { config } from '@tldl/shared';

export const configRoutes = new Hono();

configRoutes.get('/', (c) => {
  return c.json(config);
});
