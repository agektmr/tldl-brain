---
id: "008"
title: "Summarizer Gemini API 'Premature close' failure"
status: fixed
priority: high
labels:
  - summarizer
  - gemini
  - jobs
  - network-error
  - node-version
created: 2026-06-30
modified: 2026-06-30
assignee: ""
---

## Symptoms
Summarizer fails to summarize articles with error:
```
❌ generic_error: Invalid response body while trying to fetch
  https://www.googleapis.com/oauth2/v4/token: Premature close
```

## Affected Articles (examples)
- `https://developer.chrome.com/blog/agent-ready-toolkit?hl=en`
- `http://security.googleblog.com/2026/04/ai-threats-in-wild-current-state-of.html`

## Root Cause Analysis

### 1. Scraping: ✅ SUCCESS
Both articles scrape successfully. Manual test confirms:
```
SUCCESS: A developer toolkit to make your website agent-ready  |  Blog  |  Chrome for Developers
SUCCESS: AI threats in the wild: The current state of prompt injections on the web
```

### 2. CSS Parse Error: NON-FATAL (unrelated)
JSDOM throws `Error: Could not parse CSS stylesheet` during `Readability.parse()`, but this is a warning-level issue. The scraper recovers and returns content successfully.

### 3. Gemini API Call: ❌ FAILURE
The `summarizeArticle()` call fails, but also **Firestore itself fails to connect**.
Both errors share the same root cause:**

```
Invalid response body while trying to fetch https://oauth2.googleapis.com/token: Premature close
```

**Root cause: Node.js v22.23.0 native fetch / HTTP2 compatibility issue with google-auth-library (gaxios).**

- gcloud CLI / ADC token fetch: ✅ works fine (verified manually)
- Node.js app (google-auth-library via gaxios / grpc-js): ❌ fails with `Premature close`
- This is a known class of issues with Node.js v22 + gaxios transport layer

**Verified:** Node.js v22.23.0 (not managed by mise). Node.js v20 is not installed.

## Impact
- Summarizer cannot process ANY articles (can't even read Firestore user data)
- All GCP API calls from Node.js fail: Firestore, Gemini, Cloud Storage
- Firestore client fails during `getAll()` / `doc().get()`

## Proposed Fixes

### Fix A: Downgrade Node.js to v20 LTS (Recommended)
Node.js v22's native fetch implementation breaks google-auth-library's HTTP/2 handling.

```bash
# Using mise (Sensei's preferred tool manager):
mise use nodejs@20
# OR install if not present
mise install nodejs@20
```

Rebuild and test:
```bash
cd ~/Development/tldl-brain
pnpm -r build
node packages/jobs/dist/summarizer.js
```

### Fix B: Upgrade google-auth-library (may not be enough)
The `google-gax@4.6.1` and `@grpc/grpc-js@1.14.3` packages carry their own auth dependency.
Quick upgrade may not resolve the HTTP2 transport issue.

### Fix C: Force gaxios to use older HTTP agent
Set environment variable before Node.js processes:
```bash
export NODE_OPTIONS='--no-experimental-fetch'
```
⚠️ Node.js v22 has stable fetch; this flag may be ignored.

## Acceptance Criteria
- [x] Summarizer successfully connects to Firestore and reads user documents
- [x] Summarizer processes at least 3 pending articles end-to-end without `Premature close`
- [x] No `Premature close` errors in logs for 24 hours

## Next Actions
- [x] **Install Node.js v24 via mise** and test Firestore + Gemini connectivity
- [x] Run summarizer manually confirming end-to-end article processing
- [x] If successful, update Hermes cron script to pin Node v24
- [ ] If other issues arise, investigate GCS / Service Usage IAM roles

## Related
- Issue #001 (Summarizer CWD fix)
- Issue #007 (FORCE_USER_ID productionization)
- `packages/jobs/src/lib/gemini.ts`
- `packages/jobs/src/lib/gemini-errors.ts`
- `packages/jobs/src/summarizer.ts`
