# SCHEMA.md — TLDL Brain Wiki Conventions

> This file is the rulebook for every agent (LLM job or human) that writes to
> this wiki. The Wiki Builder embeds it in its prompts on every run.
> Source of truth: `packages/jobs/assets/SCHEMA.md` (synced to `/wiki/SCHEMA.md`
> at job start — do not edit the wiki copy directly).

schema_version: 1

## 1. Page Types & Locations

| type         | directory      | purpose                                      |
|--------------|----------------|----------------------------------------------|
| `entity`     | `entities/`    | A person, company, product, model, or org    |
| `concept`    | `concepts/`    | A technology, technique, standard, protocol  |
| `comparison` | `comparisons/` | Side-by-side analysis of 2+ entities/concepts|
| `query`      | `queries/`     | A filed question with a synthesized answer   |

Filename is always `{key}.md` and must equal the `key` frontmatter field.

## 2. Frontmatter

Required on every page:

```yaml
---
type: entity | concept | comparison | query
key: lowercase-kebab-slug        # must match filename
status: active | deprecated | merged
tags:                            # from taxonomy (§4) only
  - digital-identity
created: YYYY-MM-DD              # first creation
updated: YYYY-MM-DD              # bump on every content change
sources:                         # URLs or raw/ paths this page derives from
  - https://example.com/article
---
```

Optional fields:

```yaml
aliases: [openai-inc, open-ai]   # alternate names; used for entity resolution
confidence: high | medium | low  # default: medium
contested: true                  # set when unresolved contradictions exist
```

Type-specific optional fields (keep if present, never invent beyond these):
- entity: `role`, `urls`, `hq`, `affiliation`, `locale`, `timezone`
- concept: `region`

Compatibility rules for legacy pages (written before this schema):
- Readers MUST accept `source:` (string) as equivalent to `sources:` (list);
  writers always write `sources:` as a list.
- Readers MUST accept missing `key` (derive from filename), missing
  `created`/`updated` (treat as unknown), missing `status` (treat as `active`).
- When updating a legacy page, normalize it to this schema in the same edit.
- NEVER delete frontmatter fields you do not recognize.

## 3. Key (Slug) Rules

- Lowercase ASCII kebab-case: `sam-altman`, `transformer-architecture`.
- Drop corporate suffixes (`Inc`, `Corp`, `LLC`) and articles (`the`).
- People: full name, kebab-cased (`andrej-karpathy`).
- Before creating a page, search existing pages by `key` AND `aliases`.
  "OpenAI", "Open AI", "openai.com" are the SAME entity — one page only.
- If an entity is commonly known by multiple names, pick the most common as
  `key` and record the rest in `aliases`.

## 4. Tag Taxonomy

Use ONLY these tags. Lowercase kebab-case, no plurals.

- **Identity & security:** `digital-identity`, `authentication`, `passkeys`,
  `federation`, `identity-proofing`, `identity-wallet`, `machine-identity`,
  `workload-identity`, `attestation`, `security`, `standards`
- **AI:** `ai-agents`, `llm`, `agent-memory`, `multi-agent`, `ai-researcher`,
  `ai-model`
- **Infra:** `cloud-native`, `kubernetes`, `service-mesh`, `local-first`
- **Entity kinds:** `company`, `person`, `product`, `big-tech`
- **Misc:** `web-standards`, `privacy`, `payments`

If no tag fits, use the closest one AND append a line to `log.md`:
`YYYY-MM-DD PROPOSED-TAG: <tag> for <key> — <reason>` (a human reviews and
adds it to this taxonomy if accepted). Do not use unlisted tags in pages.

## 5. Page Body Structure

Every page starts with `# {Title}` (human-readable name; this is the page
title — there is no `title:` frontmatter field).

- **entity:** `## Identity` (what/who it is), fact sections as needed
  (`## Products`, `## Activities`...), `## Relationship` ([[wikilinks]] with a
  one-line reason each), `## Source`
- **concept:** `## Definition` (1–3 sentences), `## Key Points`,
  `## Relationship`, `## Source`
- **comparison:** `## Verdict` (summary), `## Comparison` (dimension table),
  `## Relationship`, `## Source`
- **query:** `## Question`, `## Answer`, `## Evidence`, `## Source`

`## Source` lists where the content came from (URLs or `raw/` paths), matching
the `sources:` frontmatter.

## 6. Creation & Merge Rules

**Create a new page only when:**
- entity: the article substantially discusses it — at least two distinct,
  durable facts can be extracted. A passing mention is NOT enough.
- concept: the article defines or explains it (not merely name-drops it).

**When a page already exists (matched by key or alias): always merge.**
1. Incorporate new facts without deleting existing ones.
2. On contradiction: keep both statements, each annotated with its date and
   source, and set `contested: true`.
3. Add new `[[wikilinks]]` for newly related pages; never remove existing ones.
4. Append new sources to `sources:`; bump `updated:`.
5. Preserve sections and fields you don't understand.

**Wikilinks:** `[[key]]` form (the target page's key, not its display title).
Link the first mention per section; don't link inside headings.

## 7. Index & Log

- `index.md` — catalog of all pages grouped by type. Regenerated by the Wiki
  Builder from the Firestore `wikiPages` index; do not edit by hand.
- `log.md` — append-only chronological log. One line per action:
  `YYYY-MM-DD {created|updated|merged} {key} ← {source}`.

## 8. Immutability

- `raw/` is archive memory: never modify or delete files under `raw/`.
- Wiki pages under `entities/`, `concepts/`, `comparisons/`, `queries/` are
  living documents: update freely under the merge rules above.

## 9. OKF Alignment (Open Knowledge Format v0.1)

This wiki targets [OKF v0.1](https://github.com/GoogleCloudPlatform/knowledge-catalog) as its interchange format.  
OKF requires only `type` in frontmatter and otherwise allows producer-defined extensions; consumers MUST tolerate unknown keys. Therefore the existing TLDL schema fields (`key`, `status`, `created`, `updated`, `sources`, etc.) remain valid as OKF extensions.

### Changes introduced for OKF conformance
- **Root `index.md`** may include frontmatter `okf_version: "0.1"` (allowed by OKF §11; the only `index.md` that may carry frontmatter).
- **New pages** SHOULD include OKF recommended fields when applicable:
  - `title` — display name
  - `description` — one-line summary
  - `resource` — canonical URI of the underlying asset
  - `timestamp` — ISO 8601 last-modified time (mapped from `updated`/`modified`)
- **Directory listings** (`index.md` bodies) SHOULD use standard markdown links `[text](path)` rather than `[[wikilink]]` so that generic OKF consumers can traverse bundles without Obsidian-specific parsing.
- **Page body links** may continue using `[[wikilink]]` for Obsidian graph-view compatibility; this is treated as a markdown-extension tolerated by OKF consumers that do not understand the syntax (they simply see literal `[[...]]` text).

### Field mapping reference
| OKF field   | TLDL native          | Notes                                      |
|-------------|----------------------|--------------------------------------------|
| `type`      | `type`               | Required by both.                          |
| `title`     | —                    | Add to new pages; absent on legacy.        |
| `description` | —                  | Add to new pages.                          |
| `resource`  | —                    | Add when a canonical URI exists.           |
| `timestamp` | `updated` / `modified` | Use native fields for modifications.     |
| (path)      | `key`                | `key` kept as native extension.            |
| `tags`      | `tags`               | Identical.                                 |
