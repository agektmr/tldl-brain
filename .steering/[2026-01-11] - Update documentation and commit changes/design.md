# Design: Documentation Update and Asset Integration

## Technical Decisions

### 1. Documentation Relocation
- Following the new mandatory guidelines in `AGENTS.md`, `PRD.md` and `PDD.md` are moved to the `/devdocs/` directory.
- A new `Architecture Design.md` is created in `/devdocs/` to centralize technical specifications.

### 2. Model Versioning
- Explicitly identified **Gemini 3.0 Flash** as the primary model for summarization and scripting to avoid confusion with 1.5.
- Documented the use of **Google Cloud Text-to-Speech (Wavenet)** as the stable audio generation solution.

### 3. Steering Structure
- Migrated from flat markdown files to the new directory-based structure: `/.steering/[YYYY-MM-DD] - [Task name]/` containing `requirement.md`, `design.md`, and `tasklist.md`.

## Rationale
- Moving docs to `/devdocs/` improves project organization and follows the updated agent guidelines.
- The new steering structure provides better granularity and tracking for complex tasks.
- Accurate model documentation ensures that future agents or developers understand the exact capabilities being used.
