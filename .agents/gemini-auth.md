---
type: concept
key: tldl-brain-gemini-auth
title: TLDL Brain — Gemini API 認証アーキテクチャ
created: 2026-07-19
modified: 2026-07-19
status: active
tags:
  - tldl-brain
  - gemini
  - authentication
  - architecture
---

## 概要

TLDL Brain は Gemini API 呼び出しにおいて **「ユーザーごとの API キー」モデル** を採用している。グローバル `GEMINI_API_KEY` 環境変数は不要。各ユーザーのキーは Firestore に暗号化保存され、ランタイムで復号される。

## 現在の状態（2026-07-19）

✅ **本番認証パスは完全に稼働中。ユーザーごとの Gemini API キーはすでに Firestore に保存済み。**

`.zshrc` に残っている `export GEMINI_API_KEY` は**冗長なフォールバック**であり、削除しても動作に影響しない。

## 設計（2026-04-19）

`docs/superpowers/specs/2026-04-19-per-user-gemini-api-key-design.md` に詳細。

| 項目 | 内容 |
|------|------|
| キー保存 | Firestore `users/{id}.geminiApiKey`（AES-256-GCM 暗号化） |
| 暗号化キー | 環境変数 `ENCRYPTION_KEY`（base64, 32バイト） |
| 復号モジュール | `packages/shared/src/crypto.ts`（`encrypt()` / `decrypt()`） |
| バリデーション | キー保存時に Gemini 軽量テスト呼び出し |
| キー未設定時 | そのユーザーの処理をスキップ、通知を作成 |

## 各コードパスの実装状況

### 1. サーバー同期処理 (`sync-processor.ts` L111-117)

```typescript
async function resolveUserApiKey(userId: string): Promise<string | null> {
  const userDoc = await collections.users.doc(userId).get();
  const blob = userDoc.data()?.geminiApiKey as EncryptedBlob | undefined;
  if (blob) {
    try { return decrypt(blob); } catch { /* fall through */ }
  }
  return process.env.GEMINI_API_KEY || null;  // ← dev fallback（本番では不要）
}
```

- ユーザーキーを優先（Firestore → 復号）
- なければ `GEMINI_API_KEY` 環境変数 → なければ null
- null の場合 `processSync()` は `Error` を投げる

### 2. Summarizer ジョブ (`summarizer.ts` L45-69)

```typescript
async function resolveUserKey(userId: string, blob?: EncryptedBlob): Promise<string | null> {
  if (!blob) {
    await createNotification(db, userId, 'gemini_key_missing', ...);
    return null;
  }
  try { return decrypt(blob); }
  catch (err) { ... }
}
```

- **環境変数フォールバックなし**（厳格な per-user 実装）
- キー未設定 → 通知作成 + スキップ（グレースフル）

### 3. Wiki ビルド (`wikibuild.ts` L131-141)

`sync-processor.ts` と同じパターン（ユーザーキー優先、env フォールバック）

### 4. Podcaster (`podcaster.ts` L101)

`summarizer.ts` と同じパターン

## GEMINI_API_KEY 環境変数の状態

| 場所 | 状態 | 備考 |
|------|------|------|
| `.env` | ✅ コメントアウト済み | 仕様通り |
| `~/.zshrc` | ⚠️ `export` あり | **不要・削除推奨**（per-user key があれば十分） |

## ADC / OAuth について

ADC（Application Default Credentials）による Gemini 認証は実装されていないが、**per-user API キーがすでに稼働しているため不要**。

- `@google/genai` の `GoogleGenAI` コンストラクタは常に `{ apiKey }` を受け取る
- `apiKey` なしのコンストラクタ（ADC フォールバック）を使うコードパスは存在しない
- `GoogleAuth` が使われているのは Cloud Run Jobs API 呼び出しのみで、Gemini とは無関係

## 現在の認証フロー

```
記事追加 (/add)
  ↓
sync-processor.ts
  ↓
resolveUserApiKey(userId)
  ├─ Firestore users/{id}.geminiApiKey を復号 → キー取得 ✅ 本番パス
  ├─ なければ GEMINI_API_KEY env → ⚠️ 開発用フォールバック（削除可能）
  └─ なければ Error → 500
  ↓
GoogleGenAI({ apiKey }) → Gemini API 呼び出し
```

## 起動に必要な環境変数

| 変数 | 必須 | 備考 |
|------|------|------|
| `ENCRYPTION_KEY` | ✅ | ユーザーキーの暗号化/復号に使用 |
| `GEMINI_API_KEY` | ❌ | 不要。per-user key でカバー済み |
| `GOOGLE_CLOUD_PROJECT` | ✅ | Firestore 接続に使用 |

## ユーザーがキーを設定する方法

1. TLDL Brain の Settings 画面で Gemini API キーを入力
2. サーバーがバリデーション（軽量テスト呼び出し）→ AES-256-GCM 暗号化 → Firestore に保存
3. 次回の Summarizer / Wiki ビルド / 同期処理からそのキーが使われる

## セキュリティ上の注意

- `.zshrc` の `export GEMINI_API_KEY` は Hermes セッションから `read_file` で読めるため、**削除が推奨される**
- 削除後も per-user key（Firestore 暗号化保存）で全機能が動作する
- `ENCRYPTION_KEY` は `.env` に残るが、これは生 API キーではなく暗号化キーであり、単体では API 呼び出しに使えない

## 関連ファイル

- `docs/superpowers/specs/2026-04-19-per-user-gemini-api-key-design.md`
- `docs/superpowers/plans/2026-04-19-per-user-gemini-api-key.md`
- `packages/shared/src/crypto.ts`
- `packages/server/src/lib/sync-processor.ts`
- `packages/jobs/src/summarizer.ts`
- `packages/jobs/src/wikibuild.ts`
- `packages/jobs/src/podcaster.ts`
- `packages/server/src/api/users.ts`