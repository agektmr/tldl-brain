# Issue Tracker

This directory tracks TLDL Brain issues in a GitHub-style local tracker. Any agent opening this project should be able to see "what needs to be done next" at a glance and continue autonomously.

## 🗂️ File Naming Convention

`NNN-kebab-case-title.md`

- `NNN`: three-digit serial number (001, 002, ...) matching the # in NEXT.md.
- Keywords: lowercase English letters and hyphens only.

## 🏷️ Required Frontmatter

Every issue file must have YAML frontmatter at the top:

```yaml
---
id: "NNN"
title: "Human-readable title"
status: open          # open | in-progress | closed | wontfix
priority: medium      # critical | high | medium | low
labels:
  - label-one
  - label-two
created: YYYY-MM-DD
modified: YYYY-MM-DD
assignee: ""           # agent name or empty
---
```

## 📋 Status Definitions

| Status | Meaning |
|--------|---------|
| `open` | Not started. Listed in the "next actions" of NEXT.md. |
| `in-progress` | Someone is working on it. Write your name in `assignee`. |
| `closed` | Completed. Append the completion date and summary to the end of the issue file. |
| `wontfix` | Intentionally not addressed. State the clear reason in a `## Why Wontfix` section. |

## 🔄 Update Procedure

1. **When starting work**: Set issue `status` → `in-progress`, `assignee` → your name, `modified` → today's date.
2. **When finished**: Set issue `status` → `closed`, append close date & summary to the end of the file, `modified` → today's date.
3. **Always also**: Update the parent [NEXT.md](NEXT.md) summary table and Dashboard counts.

## ➕ Creating a New Issue

1. Copy [TEMPLATE.md](TEMPLATE.md).
2. Assign a serial number `NNN` (max existing +1).
3. Fill in the content.
4. Add it to the appropriate Priority section in [NEXT.md](NEXT.md).
5. Increment the Open count in the NEXT.md Dashboard.
