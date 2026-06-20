import type { Context } from 'hono';
import type { AppVariables } from '../types.js';
import { handleResendWebhook } from './resend.js';

type AppContext = Context<{ Variables: AppVariables }>;

export type WebhookHandler = (
  c: AppContext,
  userId: string,
  payload: Record<string, unknown>
) => Promise<Response>;

export interface WebhookProviderField {
  key: string;
  label: string;
  placeholder?: string;
}

export interface WebhookProviderMeta {
  key: string;
  name: string;
  handler: WebhookHandler;
  fields: WebhookProviderField[];
}

export const WEBHOOK_PROVIDERS: Record<string, WebhookProviderMeta> = {
  resend: {
    key: 'resend',
    name: 'Resend',
    handler: handleResendWebhook,
    fields: [{ key: 'apiKey', label: 'API Key', placeholder: 're_...' }],
  },
};
