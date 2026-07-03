---
id: "014"
title: "Backend: Webhook Provider configuration API expansion"
status: open
priority: low
labels: [backend, webhook, api, ui-blocker]
created: 2026-07-18
modified: 2026-07-18
assignee: ""
---

## Description
Settings > Podcast SettingsにWebhook ProviderのCRUD UIを追加するため、APIの詳細設計・拡張が必要。現在 `dashboard.tsx` には既存プロバイダー管理UIがあるが、モックアップでは含まれていない。

## Root Cause
Webhook Providerはすでにデータモデル・ベースAPIは存在する（`webhookProviders` user field, `WEBHOOK_PROVIDERS` メタデータ）。ただし以下が未確認：
1. `POST /api/webhooks/:provider/:userId` の署名検証と保存
2. Provider固有の追加フィールド（`meta.fields`）の設定保存API
3. フロントエンドからのProvider追加/削除/保存フロー

## Acceptance Criteria
- [ ] `GET /api/webhooks/providers` — 利用可能なプロバイダー一覧とメタデータ
- [ ] `PUT /api/user/webhooks/:provider` — Provider設定保存（URL, secret, カスタムフィールド）
- [ ] `DELETE /api/user/webhooks/:provider` — Provider削除
- [ ] フロントエンド：Provider設定フォーム動的生成（meta.fieldsベース）
- [ ] フロントエンド：未設定Providerの追加UI

## Next Actions
- [ ] `packages/server/src/lib/webhook-providers/` の既存API調査
- [ ] `user.webhookProviders` のFirestoreスキーマ確認
- [ ] 既存ダッシュボードの設定保存ロジック（`saveWebhookProvider()`）調査

## Related
- Original UI: `packages/server/src/view/dashboard.tsx` Lines 278-335
- Blocked UI mockup task: Webhook Providers section in Podcast Settings
- `@session:default/1520762430014099496`

## Notes
- UIモックアップでの追加は本issue解決後に行う（Sensei方針：ロジック先、UI後）
- 優先度Low：コア機能ではない、設定画面の拡張要素
