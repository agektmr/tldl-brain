---
id: "016"
title: "BeerCSS mockup: CSS parse error blocks .app-fab and later rules"
status: open
priority: medium
labels: [beercss, design, mockup, css, frontend]
created: 2026-07-18
modified: 2026-07-18
assignee: "pinoko"
---

## Description
`.app-fab` のCSSクラスベーススタイルがブラウザで適用されない問題。`<style>` タグのテキスト上には `.app-fab { ... }` のルールが存在するが、ブラウザのCSSOMには反映されない。
現在はインラインスタイルで回避しているが、これは長期的な解決策ではなく、クラス駆動に戻す必要がある。

## Root Cause
`<style>` ブロックの後半で **CSSパースエラー** が発生しており、`.app-fab` ルール以降（あるいは直前）のスタイルがCSSOMから無視されていると推測される。

## Acceptance Criteria
- [ ] `.app-fab` クラスだけでFABが正しく表示される（インラインスタイル不要）
- [ ] `<style>` タグ内のCSSパースエラーを完全に排除する
- [ ] 後続のCSSルール（.app-fab以降に追加されたルールも含む）が全て有効になる
- [ ] 将来的なCSS追加でも同様の問題が起こらないような構造にする

## Next Actions
- [ ] `<style>` タグのCSSを外部ファイル（`app.css`）に切り出してパースエラーの特定を容易にする
- [ ] ブラウザconsoleで `document.querySelector('style').textContent` をチェックし、実際のテキストとCSSOMルール数を比較
- [ ] CSS Validator（W3Cや他把）に通してパースエラーの箇所を特定
- [ ] 問題箇所を修正した後、インラインスタイルを `.app-fab` クラスに移行

## Related
- `~/Development/tldl-brain/design-mockup/index.html`
- Issue `#012` — BeerCSS Account card overflow（同様のBeerCSSスタイル問題）
- `@session:default/1520762430014099496`

## Notes
- ユーザーFB: "inline style追加してまで表示したいかと言われたら、いらない。全体のUXをベースに後で見直そう"
- 優先度Mediumとしたが、デザイン全体のUX見直しフェーズで解決予定
