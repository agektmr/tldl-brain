# Task List

## Feature 1: Allow Re-adding Articles from Previous Days
- [x] Modify duplicate check in `add.ts` to compare dates
- [x] Add composite index to `firestore.indexes.json`
- [x] Update test mocks in `add.test.ts`

## Feature 2: Paginated `/episodes` Page
- [x] Create `episodes-page.ts` with paginated episode listing
- [x] Mount route in `index.ts`
- [x] Add "View All →" link in dashboard episodes section

## Feature 3: Editable Titles on `/articles` Page
- [x] Add edit button next to article titles
- [x] Add CSS for `.btn-edit` and `.title-edit-input`
- [x] Add `editTitle()` and `handleAuthError()` JS functions

## Verification
- [x] `pnpm typecheck` passes for `@tldl/api`
- [x] `pnpm test` passes for `add.test.ts` and `articles.test.ts`
- [x] Pre-existing test failures in `users.test.ts` and `shared/constants.test.ts` confirmed unrelated
