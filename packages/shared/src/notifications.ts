import type { Firestore } from '@google-cloud/firestore';
import type { NotificationType, NotificationSeverity, UserNotification } from './types.js';

export const NOTIFICATION_DEDUP_WINDOW_MS = 6 * 60 * 60 * 1000; // 6 hours

const DEFAULT_SEVERITY: Record<NotificationType, NotificationSeverity> = {
  gemini_key_missing: 'warning',
  gemini_key_invalid: 'error',
  summarization_failed: 'warning',
  podcast_failed: 'error',
  tts_failed: 'error',
  quota_exceeded: 'warning',
  generic_error: 'error',
};

export interface CreateNotificationOptions {
  severity?: NotificationSeverity;
  context?: Record<string, string>;
}

/**
 * Create a UserNotification, or update `createdAt` on an existing unread
 * notification of the same type within the dedup window.
 *
 * The read and write are wrapped in a Firestore transaction to prevent
 * duplicate notifications from concurrent callers (e.g. summarizer + podcaster).
 *
 * Returns null (best-effort) if Firestore is unavailable — callers must not
 * propagate this failure.
 */
export async function createNotification(
  db: Firestore,
  userId: string,
  type: NotificationType,
  message: string,
  options: CreateNotificationOptions = {}
): Promise<UserNotification | null> {
  try {
    const now = new Date();
    const windowStart = new Date(now.getTime() - NOTIFICATION_DEDUP_WINDOW_MS);

    const col = db.collection('user_notifications');

    return await db.runTransaction(async (tx) => {
      const snap = await tx.get(
        col
          .where('userId', '==', userId)
          .where('type', '==', type)
          .where('createdAt', '>=', windowStart)
          .orderBy('createdAt', 'desc')
          .limit(1)
      );

      if (!snap.empty) {
        const doc = snap.docs[0];
        const data = doc.data();
        if (!data.readAt) {
          const updates = {
            createdAt: now,
            message,
            ...(options.context ? { context: options.context } : {}),
          };
          tx.update(doc.ref, updates);
          return {
            id: doc.ref.id,
            userId,
            type,
            severity:
              options.severity ??
              (data.severity as NotificationSeverity) ??
              DEFAULT_SEVERITY[type],
            message,
            ...(options.context ? { context: options.context } : {}),
            createdAt: now,
          } satisfies UserNotification;
        }
      }

      const notificationData: Omit<UserNotification, 'id'> = {
        userId,
        type,
        severity: options.severity ?? DEFAULT_SEVERITY[type],
        message,
        ...(options.context ? { context: options.context } : {}),
        createdAt: now,
        readAt: null,
      };

      const ref = col.doc();
      tx.set(ref, notificationData);
      return { id: ref.id, ...notificationData } satisfies UserNotification;
    });
  } catch (error) {
    console.error('[notifications] createNotification failed', { userId, type, error });
    return null;
  }
}
