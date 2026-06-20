# Requirement

## Objective
Improve the Add Article page and clean up the Chrome extension UI.

## User Stories
1. As a user, I want to add multiple URLs without page navigation so I can quickly queue articles.
2. As a user, I want a simpler extension UI without unnecessary elements like User ID and logout button.
3. As a user, I want the extension to sync logout state with the web app.

## Success Criteria
- [x] `/add` page submits URLs via JavaScript without page reload
- [x] Success/error messages update dynamically
- [x] Input clears after successful submission
- [x] User ID section removed from extension popup
- [x] Logout button removed from extension popup
- [x] Extension clears session when user logs out from web
