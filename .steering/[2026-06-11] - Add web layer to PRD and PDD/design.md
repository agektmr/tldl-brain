# Design

## Key decisions

1. **API service is a Cloud Run service** mounting the same GCS FUSE volume as
   the jobs, read-only. Added to the PDD §1 architecture diagram with its three
   clients (browser, Chrome extension, podcast app).
2. **Audio delivery through the server**, not public GCS. The wiki bucket holds
   private raw articles and knowledge pages, so enclosure URLs are
   `{APP_BASE_URL}/audio/{rssToken}/{date}.mp3`, streamed via the storage
   abstraction with HTTP Range support (required by podcast clients).
   `podcastScripts.audioFilePath` stores a relative path.
3. **RSS feed stays dynamic** (generated from `podcastScripts`), matching the
   existing `feed.ts` pattern. Removed the "append item to feed" step from the
   podcastgen job flow.
4. **Wiki browsing is read-only in MVP**: `/wiki` index from the `wikiPages`
   Firestore collection (not directory listing), `/wiki/:type/:slug` rendered
   with the existing markdown renderer extended with `[[wikilink]]` resolution
   (slug → title → aliases; unresolved links render as `.broken-link` text).
5. **PRD Out of Scope updated**: web dashboard removed from exclusions
   (now in scope); wiki *editing* UI and full-text search added as exclusions.

## Edits

- `devdocs/PRD.md`: new §3.5 Web Layer; §5 Out of Scope rewritten.
- `devdocs/PDD.md`: §1 diagram updated; Job C flow step 8 replaced; new §5 Web
  Layer (route map, audio delivery, wiki rendering); old §5–§8 renumbered to
  §6–§9; env table gains `APP_BASE_URL`; §8 package tree expanded to match the
  real `packages/server` layout (`api/`, `pages/`, `view/`); §9 cross-reference
  table gains auth/pages/markdown rows.
