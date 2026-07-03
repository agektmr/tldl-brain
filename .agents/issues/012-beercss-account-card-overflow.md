---
id: "012"
title: "BeerCSS mockup: Account card .field overflow in Settings page"
status: open
priority: high
labels: [beercss, design, mockup, ui]
created: 2026-07-18
modified: 2026-07-18
assignee: "pinoko"
---

## Description
SettingsページのAccountカード内で、`.field.label`（Email入力欄）とボタン群（Regenerate / Delete）がカード境界をはみ出して表示される。`.card.padding` の中にBeerCSSの `.field` を入れると、`.field` の自動ネガティブマージンが `.padding` の左右余白と干渉し、カード外にコンテンツが溢れる。

## Root Cause
BeerCSSの `.field`（特に `.field.label`）は以下の挙動を持つ：
1. `margin: 0 -1rem`（親paddingを打ち消して左右に広がる）
2. `min-inline-size: -webkit-fill-available` / `-moz-available`（ブラウザのレイアウト計算で親幅を無視して中身の幅に広がる）
3. 内部の `<fieldset>` デフォルトスタイルが幅を維持しようとする
4. `.card.padding` は親に `padding: 1.5rem` を持つため、結果として `.field` が負のmargin + fill-available の相互作用でカード外に溢れる

`.card { min-width: 0; overflow: hidden; }` と `.field { min-inline-size: 0; width: 100%; }` のCSSオーバーライドは、一部のブラウザ（WebKit）では効かない。

## Acceptance Criteria
- [ ] Settings > AccountカードのEmailフィールドがカード境界内に完全に収まる
- [ ] Regenerate / Deleteボタンがカード境界内に完全に収まる
- [ ] 他のカード（RSS設定等）と見た目が不揃いにならない
- [ ] BeerCSSの `.field.label` スタイルを維持するか、代替として自然な見た目にする
- [ ] 将来的な BeerCSS バージョンアップでも影響を受けにくい構造にする

## Next Actions
- [ ] `@media` クエリと実ブラウザ（Chrome, Safari, Firefox）で `.field` の computed styleを調査
- [ ] `.card.padding` の代わりに `.card` + 手動paddingラッパーを検討
- [ ] `.field` を使わずに `<label>` + `<input>` の素のHTMLとして再現し、他の `.field` 使用箇所との見た目整合性を確認
- [ ] BeerCSSの `.field` 調整用火炎兵対策を `.agents/sessions/` と skill の `layout-pitfall-cookbook.md` に記録

## Related
- `~/Development/tldl-brain/design-mockup/index.html` — Line ~619-630 Account card
- `~/.hermes/skills/beercss/references/layout-pitfall-cookbook.md` — BeerCSSの既知のレイアウト問題
- Issue `#009-docker-compose-branch` — 類似の frontend レイアウト問題の文脈
- `@session:default/1520762430014099496` — 本件を含むBeerCSS design session

## Notes
- ユーザーからのフィードバック: "もう少し細かいところを見ていきたい" に対応中に発覚
- div.field → fieldset内部のmargin打ち消しより、`overflow:hidden`カードの方が安全と仮説
- Accountカードの `.padding` クラスを維持したまま解決するのが Ideal
