# Design: Centralized Extension ID Configuration

## Technical Decisions

### 1. Centralized Configuration
- Created `packages/shared/src/config.json` to store the `EXTENSION_ID`.
- This ensures that the extension ID is defined in one place and can be shared across packages.

### 2. Dynamic Configuration Delivery
- Implemented a new API endpoint `/api/config` that serves the centralized configuration.
- Updated the public HTML files (`index.html`, `signup.html`) to fetch the `EXTENSION_ID` dynamically from this endpoint instead of using a hardcoded placeholder.

### 3. Messaging Bridge
- Fixed the `chrome.runtime.sendMessage()` call by ensuring it uses the correct, dynamically fetched `EXTENSION_ID`.

## Rationale
- Hardcoding the extension ID in multiple HTML files is error-prone and difficult to maintain.
- Dynamic fetching allows for easier configuration changes without modifying static HTML files.
