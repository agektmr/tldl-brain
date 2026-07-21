# TLDL Brain — NEXT.md

> **All agents: Read this file first before any task.**

## 🚀 How to Use

1. Open issues are listed below by priority. Pick the top `open` or `in-progress` item.
2. Follow the issue link for full details, root cause, and next actions.
3. When you start working, update the issue's `status` to `in-progress` and add your name to `assignee`.
4. When done, update `status` to `closed` and update this `NEXT.md`.
5. To create a new issue, copy [TEMPLATE.md](TEMPLATE.md).

---

## 🔥 Priority: HIGH

||| # | Issue | Status | Next Action |
|---|---|---|-------|--------|-------------|
||| 001 | [Summarizer spawn CWD fix](001-summarizer-cwd-fix.md) | closed | Fixed: added `cwd: path.dirname(scriptPath)` to spawn |
||| 003 | [articles/user_articles deadlock](003-article-status-deadlock.md) | closed | Fixed: catch block and failed-skip path now also update user_articles |
||| 004 | [CLI auth 401](004-cli-auth-401.md) | closed | Fixed: added `brain login` command that exchanges rssToken for a session token stored in ~/.tldl/config.json |
||| 012 | [BeerCSS Account card overflow](012-beercss-account-card-overflow.md) | open | `.field.label` in `.card.padding` overflows card boundary in Settings page |
|||| 015 | [Gemini API key missing banner mockup](015-mockup-gemini-banner.md) | open | Frontend-only: Add banner to BeerCSS mockup dashboard |

## ⚠️ Priority: MEDIUM

|||| # | Issue | Status | Next Action |
|---|---|---|-------|--------|-------------|
|||| 016 | [CSS parse error blocks FAB styling](016-css-parse-error.md) | open | Fix CSS parse error so `.app-fab` class works without inline style |
|||| 017 | [brain add duplicate silent success](017-brain-add-duplicate-silent-success.md) | open | Server returns 200 success for duplicates; CLI prints confusing "Sync complete!" |
|||| 013 | [Passkey Management API](013-passkey-management-api.md) | open | Backend: Passkey CRUD APIs needed before UI |
|||| 014 | [Webhook Provider API expansion](014-webhook-provider-api.md) | open | Backend: Webhook config APIs needed before UI |
|||| 002 | [Chrome version pinning](002-chrome-version-pin.md) | open | Pin `PUPPETEER_EXECUTABLE_PATH` or add postinstall script |
||| 005 | [CLI E2E test](005-cli-e2e-test.md) | closed | 14/14 Vitest E2E tests pass |
||| 006 | [Reset-articles tooling](006-reset-articles-tooling.md) | closed | Ported to reset-failed.ts |
||| 007 | [Summarizer FORCE_USER_ID cleanup](007-summarizer-force-user.md) | closed | Renamed FORCE_USER_ID → JOB_USER_ID |
||| 008 | [bcrypt ABI rebuild](008-bcrypt-abi-rebuild.md) | closed | N/A — bcrypt not present |

## 🌿 Priority: LOW

||| # | Issue | Status | Next Action |
|---|---|---|-------|--------|-------------|
||| 009 | [Docker Compose branch ref](009-docker-compose-branch.md) | open | Update `.env.example` branch name |
||| 010 | [Passkey listener dup](010-passkey-event-listener.md) | open | Investigate duplicated click listeners |
||| 011 | [tcsetattr warning](011-tcsetattr-warning.md) | open | Suppress or fix terminal ioctl warning |

---

## 📊 Dashboard

- **Open:** 10
- **In Progress:** 0
- **Closed:** 7

*Last updated: 2026-06-29*
