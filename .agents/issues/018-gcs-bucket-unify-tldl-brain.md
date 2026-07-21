---
id: "018"
title: "GCS バケットを tldl-brain プロジェクトに統一する"
status: closed
priority: P0
created: 2026-07-19
closed: 2026-07-19
tags: [tldl-brain, gcs, infra]
---

## 対応内容

`GCS_SUMMARIES_BUCKET` のデフォルト値を `tldl-summaries`（tldl-app プロジェクト）→ `tldl-brain-summaries`（tldl-brain プロジェクト）に変更。

- `packages/shared/src/constants.ts` L53: デフォルト値変更
- `packages/jobs/src/lib/storage.ts` L42, L63: tmp パス変更
- ルート `AGENTS.md`: GCP Project Structure 更新
- `.agents/AGENTS.md`: 同様に更新

## 残タスク

- GCP 上に `tldl-brain-summaries` バケットを実際に作成する（コード変更のみ、要 GCP 操作）
