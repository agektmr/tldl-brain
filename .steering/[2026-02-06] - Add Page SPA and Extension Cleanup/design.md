# Design

## Add Page SPA Conversion

### API Changes
- Modified POST `/add` to detect `Accept: application/json` header
- Returns JSON response `{ success: boolean, message?: string, error?: string }` for JSON requests
- Maintains backward compatibility with form POST for Web Share Target

### Frontend Changes
- Form uses `id="addForm"` instead of `method="POST" action="/add"`
- JavaScript intercepts form submit, sends fetch with JSON content type
- Dynamic alert container updates success/error messages
- Input clears after successful submission

## Extension UI Cleanup

### Removed Elements
- User ID section (HTML and JS)
- Logout button (HTML and JS)
- Associated event listeners and functions

## Logout Sync

### Extension Background Script
- Added `TLDL_LOGOUT` message handler in `background.ts`
- Clears `chrome.storage.local` on logout message

### Web Pages
- Added `sendLogoutToExtension()` function to dashboard, add, and transcript pages
- Logout function calls extension before server logout
