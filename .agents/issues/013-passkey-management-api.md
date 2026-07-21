---
id: "013"
title: "Backend: Passkey Management API & UI integration"
status: open
priority: medium
labels: [backend, passkeys, api, ui-blocker]
created: 2026-07-18
modified: 2026-07-18
assignee: ""
---

## Description
Settingsページに「Security — Passkeys」カードを追加するためには、Passkeyの一覧取得・登録・削除APIが必要。現在のモックアップではAccountカードのみで、Passkey管理UIが欠けている。

## Root Cause
`dashboard.tsx` には `<div id="passkeyList">Loading...</div>` と `registerPasskey()` 関数呼び出しがあるが、以下が未整備：
1. 登録済みパスキー一覧を返すAPIエンドポイント
2. 新規パスキー登録フロー（WebAuthn ceremony）
3. パスキー削除機能

## Acceptance Criteria
- [ ] `GET /api/passkeys` — ユーザーの登録済みパスキー一覧を返す
- [ ] `POST /api/passkeys` — 新規パスキー登録（WebAuthn create ceremony）
- [ ] `DELETE /api/passkeys/:id` — 指定パスキーの削除
- [ ] フロントエンド：新規登録ボタン → ブラウザネイティブパスキーUI起動 → 成功時リスト更新
- [ ] フロントエンド：各パスキー横に削除ボタン

## Next Actions
- [ ] 既存の `/api/auth/passkey/*` エンドポイント調査（login用にはあるはず）
- [ ] Firestoreのパスキー保存スキーマ確認
- [ ] 登録フローを `/api/auth/passkey/register` から分離 or 統合の設計判断

## Related
- Original UI: `packages/server/src/view/dashboard.tsx` Lines 401-413
- Blocked UI mockup task: Passkey Management card in Settings page
- `@session:default/1520762430014099496`

## Notes
- UIモックアップでの追加は本issue解決後に行う（Sensei方針：ロジック先、UI後）
