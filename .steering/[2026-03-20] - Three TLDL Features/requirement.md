# Requirement

## Objective
Implement three enhancements to the TLDL web app: re-adding articles, episodes page, and inline title editing.

## User Stories
1. As a user, I want to re-add a previously saved article on a different day so it appears in my next podcast.
2. As a user, I want a paginated `/episodes` page to browse all past episodes beyond the dashboard view.
3. As a user, I want to edit article titles inline on the `/articles` page without navigating away.

## Success Criteria
- [x] Re-adding the same article URL on a different calendar day creates a new `user_article`
- [x] Re-adding the same article URL on the same day returns "Article already saved"
- [x] `/episodes` page shows paginated episode list with Date, Transcript, Audio, Articles, Duration columns
- [x] Dashboard "Past Episodes" section has "View All →" link to `/episodes`
- [x] `/articles` page has edit button (pencil icon) next to each article title
- [x] Clicking edit replaces title with input; Enter saves, Escape cancels
- [x] Title changes persist via `PATCH /api/articles/:id`
