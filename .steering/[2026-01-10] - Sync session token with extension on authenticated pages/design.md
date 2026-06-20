# Design: Email-Based Auth and Extension Sync

## Technical Decisions

### 1. Email-Based Identity
- Replaced `userId` with `email` as the primary identifier for login and signup.
- Updated Firestore queries to use email for user lookup.

### 2. Extension Synchronization
- Implemented a client-side `syncExtension()` function on all authenticated pages (`dashboard`, `add`, `transcript`).
- This function uses `window.postMessage` or similar mechanisms to notify the extension of the current session token.

### 3. UI Improvements
- Added a "Log out" button and displayed the user's email in the header for better UX.
- Added an "+ Add Article" button to the dashboard for easier navigation.

## Rationale
- Email-based authentication is more user-friendly than arbitrary IDs.
- Syncing the session token ensures the extension remains authenticated without requiring a separate login flow.
