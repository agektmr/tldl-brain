import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createNotification, NOTIFICATION_DEDUP_WINDOW_MS } from './notifications.js';

describe('createNotification', () => {
  let txSetMock: ReturnType<typeof vi.fn>;
  let txUpdateMock: ReturnType<typeof vi.fn>;
  let txGetMock: ReturnType<typeof vi.fn>;
  let runTransactionMock: ReturnType<typeof vi.fn>;
  let collectionMock: any;
  let dbMock: any;

  beforeEach(() => {
    txSetMock = vi.fn();
    txUpdateMock = vi.fn();
    txGetMock = vi.fn().mockResolvedValue({ empty: true, docs: [] });

    collectionMock = {
      doc: vi.fn(() => ({ id: 'new-id' })),
      where: vi.fn(() => collectionMock),
      orderBy: vi.fn(() => collectionMock),
      limit: vi.fn(() => collectionMock),
    };

    const txMock = {
      get: txGetMock,
      set: txSetMock,
      update: txUpdateMock,
    };

    runTransactionMock = vi.fn().mockImplementation((fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock));

    dbMock = {
      collection: vi.fn(() => collectionMock),
      runTransaction: runTransactionMock,
    };
  });

  it('creates a new notification when no recent unread of same type exists', async () => {
    txGetMock.mockResolvedValueOnce({ empty: true, docs: [] });

    const result = await createNotification(dbMock, 'user-1', 'gemini_key_missing', 'msg');

    expect(runTransactionMock).toHaveBeenCalledOnce();
    expect(txSetMock).toHaveBeenCalledOnce();
    expect(txUpdateMock).not.toHaveBeenCalled();

    const [, data] = txSetMock.mock.calls[0];
    expect(data.userId).toBe('user-1');
    expect(data.type).toBe('gemini_key_missing');
    expect(data.severity).toBe('warning');
    expect(data.message).toBe('msg');

    expect(result).not.toBeNull();
    expect(result!.userId).toBe('user-1');
    expect(result!.type).toBe('gemini_key_missing');
    expect(result!.message).toBe('msg');
    expect(result!.severity).toBe('warning');
    expect(result!.createdAt).toBeInstanceOf(Date);
    expect(typeof result!.id).toBe('string');
  });

  it('calls where with correct args (userId, type, createdAt-with-Date), orderBy and limit', async () => {
    txGetMock.mockResolvedValueOnce({ empty: true, docs: [] });

    await createNotification(dbMock, 'user-1', 'gemini_key_missing', 'msg');

    const whereCalls = collectionMock.where.mock.calls;
    expect(whereCalls[0]).toEqual(['userId', '==', 'user-1']);
    expect(whereCalls[1]).toEqual(['type', '==', 'gemini_key_missing']);
    // Third where: createdAt >= windowStart (a Date instance)
    expect(whereCalls[2][0]).toBe('createdAt');
    expect(whereCalls[2][1]).toBe('>=');
    expect(whereCalls[2][2]).toBeInstanceOf(Date);

    expect(collectionMock.orderBy).toHaveBeenCalledWith('createdAt', 'desc');
    expect(collectionMock.limit).toHaveBeenCalledWith(1);
  });

  it('updates createdAt in place when unread notification of same type exists within dedup window', async () => {
    const existingRef = { id: 'existing-id' };
    txGetMock.mockResolvedValueOnce({
      empty: false,
      docs: [{ id: 'existing-id', data: () => ({ readAt: null, severity: 'warning' }), ref: existingRef }],
    });

    const result = await createNotification(dbMock, 'user-1', 'gemini_key_missing', 'updated-msg');

    expect(runTransactionMock).toHaveBeenCalledOnce();
    expect(txSetMock).not.toHaveBeenCalled();
    expect(txUpdateMock).toHaveBeenCalledOnce();

    const [ref, update] = txUpdateMock.mock.calls[0];
    expect(ref).toBe(existingRef);
    expect(update).toHaveProperty('createdAt');
    expect(update.message).toBe('updated-msg');

    expect(result).not.toBeNull();
    expect(result!.id).toBe('existing-id');
    expect(result!.createdAt).toBeInstanceOf(Date);
    expect(result!.message).toBe('updated-msg');
  });

  it('uses the specified severity', async () => {
    txGetMock.mockResolvedValueOnce({ empty: true, docs: [] });

    await createNotification(dbMock, 'u', 'summarization_failed', 'x', { severity: 'error' });

    const [, data] = txSetMock.mock.calls[0];
    expect(data.severity).toBe('error');
  });

  it('dedup window is 6 hours', () => {
    expect(NOTIFICATION_DEDUP_WINDOW_MS).toBe(6 * 60 * 60 * 1000);
  });

  it('does not dedup across different types', async () => {
    // First call: no existing → creates new
    txGetMock.mockResolvedValueOnce({ empty: true, docs: [] });
    await createNotification(dbMock, 'user-1', 'gemini_key_missing', 'msg1');

    // Second call with a different type: also no existing → creates another new
    txGetMock.mockResolvedValueOnce({ empty: true, docs: [] });
    await createNotification(dbMock, 'user-1', 'podcast_failed', 'msg2');

    expect(runTransactionMock).toHaveBeenCalledTimes(2);
    expect(txSetMock).toHaveBeenCalledTimes(2);
    expect(txUpdateMock).not.toHaveBeenCalled();

    const firstData = txSetMock.mock.calls[0][1];
    const secondData = txSetMock.mock.calls[1][1];
    expect(firstData.type).toBe('gemini_key_missing');
    expect(secondData.type).toBe('podcast_failed');
  });

  it('does not dedup when existing notification has non-null readAt (creates new)', async () => {
    // The dedup query filters by createdAt window but NOT by readAt in the query;
    // readAt is checked in-memory. A doc with readAt set should cause a new notification.
    const existingRef = { id: 'read-notif-id' };
    txGetMock.mockResolvedValueOnce({
      empty: false,
      docs: [{ id: 'read-notif-id', data: () => ({ readAt: new Date(), severity: 'warning' }), ref: existingRef }],
    });

    const result = await createNotification(dbMock, 'user-1', 'gemini_key_missing', 'new-msg');

    expect(txUpdateMock).not.toHaveBeenCalled();
    expect(txSetMock).toHaveBeenCalledOnce();
    expect(result).not.toBeNull();
    expect(result!.message).toBe('new-msg');
  });

  it('returns null and does not throw when Firestore fails (best-effort)', async () => {
    runTransactionMock.mockRejectedValueOnce(new Error('Firestore unavailable'));

    const result = await createNotification(dbMock, 'user-1', 'gemini_key_missing', 'msg');
    expect(result).toBeNull();
  });
});
