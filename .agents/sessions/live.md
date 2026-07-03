## Session — TLDL Brain 問題整理 & 引き継ぎ用サマリー (2025-06-29)

> 状態: 調査完了、修正は次のスレッドで継続推奨

---

### 🔥 優先度: HIGH（次スレッドで先に直すべき）

#### 1. Summarizer ワーカーがサーバーから起動しない
- **症状**: `/api/jobs/run` で `202 Accepted` が返るが、Summarizer プロセスが実際に起動しない / 空の `userArticles` を処理して 0 件で終わる
- **根本原因**: `cloud-run-jobs.ts` の `runLocalJob()` は `process.spawn('../jobs/dist/summarizer.js', ...)` で子プロセスを起こすが、**CWD が `packages/server/dist/` のまま**で `summarizer.js` の相対パス解決が失敗している可能性
- 現在のワークアラウンド: ターミナルから直接 `node summarizer.js` を実行すれば動く（`.env` ロードも `lib/env.js` 経由で OK）
- **次のステップ**: `cloud-run-jobs.ts` の `spawn` に `cwd: path.resolve(__dirname, '../../jobs/dist')` を明示的に渡す必要あり。あるいはサーバー側から絶対パスで指定する

#### 2. Chrome バージョン不一致（Summarizer）
- **症状**: `Could not find Chrome (ver. 143.0.7499.169)` で全件失敗
- **解決済**: `npx puppeteer browsers install chrome@143.0.7499.169` でインストール完了
- **残存リスク**: プロジェクトの `package.json` が `puppeteer 24.6` を指定していたが、新しいインストールが `150.x` を入れていた。以後も Puppeteer アップグレード時に再発する可能性があるため、`.env` または `package.json` に `PUPPETEER_EXECUTABLE_PATH` を固定する仕組みを入れた方が堅牢

#### 3. articles/user_articles デッドロック
- **症状**: Summarizer が途中で失敗すると `articles` は `failed` に更新されるが、`user_articles` は `pending` のまま。結果として次回以降の Summarizer は `user_articles.pending` で発見 → `articles.failed` でスキップ → 無限ループ
- **緊急避難スクリプト**: `packages/jobs/dist/reset-articles.mjs`（`articles.status='failed'` → `'pending'` に戻す）
- **根本対策**: Summarizer のエラーハンドリングで `articles` と `user_articles` の両方を `failed` にするか、リトライ回数を持たせて一定回数で `failed` に統一する必要あり

#### 4. CLI auth 問題（401 Invalid token）
- **症状**: `brain` CLI からの Bearer Token (`rssToken`) で 401 が返る
- **調査結果**: Firestore `users` ドキュメントには `rssToken` フィールドが存在するが、`authMiddleware` の `where('rssToken', '==', token)` で見つからない
- **仮説**: `rssToken` 値に先頭/末尾スペースがあるか、サーバーと jobs の Firestore プロジェクト ID デフォルト値が異なる（server=`tldl-app`, jobs=`tldl-brain`）
- **次のステップ**: `server/src/lib/firestore.ts` の `projectId` 保証（`.env` の `GOOGLE_CLOUD_PROJECT` が読まれているか確認）、あるいは `sessions` コレクションに CLI 専用セッションを作成して sidestep

---

### ⚠️ 優先度: MEDIUM（障害ではないが仕上げたい）

#### 5. Brain CLI 完成度
- `packages/cli/src/cli.mjs` はコードとして完成。コマンド: `add`/`status`/`run`/`sources`
- 未テスト項目: `add` → sync=true での処理完了待ち挙動、`sources` の表示整形
- auth が通れば即座に使える状態

#### 6. Summarizer 強制ユーザー指定
- `FORCE_USER_ID` 環境変数で特定ユーザーの記事だけ処理できるが、実際のユーザー ID 認証フロー（ログイン済みユーザーの session cookie）との橋渡しが必要
- サーバー経由のジョブ実行なら `FORCE_USER_ID` は不要（`userId` を auth context から取得）

#### 7. サーバー再起動のたびに bcrypt.node ABI 不一致
- 発生タイミング: `pnpm install` 後の `server/dist` 実行時
- 対処: `pnpm server build` でネイティブモジュールの再ビルドが必要

---

### 🌿 優先度: LOW（気づいたこと・備忘録）

#### 8. Docker Compose develop ブランチ参照
- `.env.example` で `BRANCH=develop` を参照している。main に切り替える必要あり

#### 9. Login WithPasskey イベントリスナー重複（ブラウザ調査中）
- Chrome DevTools で同一ボタンに click イベントが3つ登録されていると報告あり。Summarizer 問題とは別件のため LOW とする

#### 10. スクリプト完了後の `tcsetattr: Inappropriate ioctl for device`
- バックグラウンドプロセスの stdout/stderr 端末設定の警告。実行には影響なし

---

### 📋 次のスレッドでやるべきこと（チェックリスト）

- [ ] Summarizer spawn 修正（`cloud-run-jobs.ts` の `cwd` 絶対パス化）
- [ ] サーバー `NODE_ENV=production` で起動確認（ポート 8080）
- [ ] `/api/jobs/run` → Summarizer 実際に動作するか確認（記事 11 件の消化）
- [ ] CLI auth を解決（401 デバッグ、あるいは sessions ドキュメント注入）
- [ ] `brain add <url>` の sync=true で実際に DB が更新される E2E テスト
- [ ] `articles`/`user_articles` ステータス整合性の修正 PR（Summarizer 側）
- [ ] `reset-articles.mjs` の消去またはツール化（`packages/jobs/src` に TS 化してビルドフロー統合）

---

### 🔗 直接確認したログ・ファイルの場所

- サーバーログ: `/tmp/server-restart15.log`
- Summarizer ログ: `/tmp/summarizer-run14.log`
- 直近のスクショ: `/tmp/screen-*.png`
- CLI 配置: `packages/cli/src/cli.mjs`
- リセットスクリプト: `packages/jobs/dist/reset-articles.mjs`
