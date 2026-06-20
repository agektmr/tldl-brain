# Task List: Extension HTML Parsing for X.com

## Implementation Tasks

- [ ] Update `manifest.json` to add content script for x.com/twitter.com
- [ ] Create content script `content.ts` to extract tweet content
- [ ] Modify `popup.ts` to detect x.com and request content from content script
- [ ] Update shared types (`SaveArticleRequest`) to accept optional content field
- [ ] Modify `POST /api/articles` to accept content and trigger immediate summarization
- [ ] Add Gemini summarization to the API layer (currently only in jobs package)
- [ ] Test the full flow on x.com

## Verification

- [ ] Build extension and load in Chrome
- [ ] Navigate to an x.com tweet
- [ ] Save via extension popup
- [ ] Verify article is saved with content and summary
