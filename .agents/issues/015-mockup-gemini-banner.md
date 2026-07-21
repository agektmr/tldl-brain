---
id: "015"
title: "Frontend: Gemini API key missing banner state"
status: open
priority: high
labels: [frontend, ui, state-management, design]
created: 2026-07-18
modified: 2026-07-18
assignee: "pinoko"
---

## Description
元のDashboard UIには `!user.geminiApiKey` 時に最上部に警告バナーが表示されるが、BeerCSSモックアップではこの要素が欠けている。モックアップの空状態（未ログイン/未設定）が不自然。

## Root Cause
モックアップはHTML静的ファイルのため、条件分岐（`!user.geminiApiKey`）を表現していない。BeerCSS化した際に警告バナーのコンポーネント化が漏れた。

## Acceptance Criteria
- [ ] Dashboardの最上部に警告バナーを追加（BeerCSSの `.banner` or 独自コンポーネント）
- [ ] バナー色：amber/warning系（元UIでは `.banner-warn`）
- [ ] メッセージ：「Gemini API key required. Articles won't be summarized...」
- [ ] Settingsへのリンク：「Configure now →」
- [ ] ダークテーマでの視認性確認

## Next Actions
- [ ] モックアップ `index.html` のDashboardセクション上部にバナーを追加
- [ ] BeerCSSのbanner/alertパターン調査（`.inverse` `.error` `.warning` 等）
- [ ] TSX実装時に `user.geminiApiKey` 条件分岐を追加（`layout.tsx` or `dashboard.tsx`）

## Related
- Original UI: `packages/server/src/view/dashboard.tsx` Lines 66-72
- `.banner-warn` スタイル: `packages/server/public/app.css`（既存カスタムCSS）
- Blocked by: None（フロントエンドのみ、ロジック変更不要）

## Notes
- フロントエンドのみの変更、ロジック変更不要 = モックアップに即追加可能
- Sensei方針「ロジック先、UI後」は適用外（backend変更なし）
