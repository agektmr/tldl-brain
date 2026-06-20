import type { User } from '@tldl/shared';

// Context variables set by auth middleware
export interface AppVariables {
  userId: string;
  user: User;
  rssToken: string;
  webhookPayload: Record<string, unknown>;
}
