---
id: "019"
title: "tldl-server-sa.json を安全に管理する"
status: open
priority: P0
created: 2026-07-19
tags: [security, tldl-brain, gcp, git]
---

## 問題

`tldl-brain/` のルートに `tldl-server-sa.json`（GCP サービスアカウントキー）が平置きされている。誤って `git commit` されると GCP への不正アクセスにつながる重大なセキュリティリスク。

## 現状

- `.gitignore` に `tldl-server-sa.json` の除外設定がない
- Hermes セッションから `read_file` で読めてしまう（ただし `.env` 同様ブロックされる可能性あり）
- そもそも ADC impersonation（`gcloud auth application-default login --impersonate-service-account`）があるため、ローカル開発では SA キーファイル不要

## 検討すべきこと

### 即時対応
- [ ] `.gitignore` に `tldl-server-sa.json` を追加
- [ ] `.gitignore` に `*.key`, `*.pem`, `*credentials*.json` も追加

### 中長期的対策
- [ ] SA キーを完全に捨てて ADC impersonation に一本化できるか検証
- [ ] 既存のキーは GCP 側でローテーション/削除すべきか
- [ ] キーファイルの置き場所として `~/.config/gcloud/` や `~/.tldl/` など標準的な場所に移動
- [ ] `.env` の `GOOGLE_APPLICATION_CREDENTIALS` 参照も含めて棚卸し

## 参考

- `tldl-brain-ops` スキル: ADC Impersonation Authentication セクション
- `tldl-brain-ops` スキル: GCS Security Audit — このリスクは 2026-06-30 にも指摘済み