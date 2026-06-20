# Design: Extension HTML Parsing for X.com

## Architecture Overview

```mermaid
sequenceDiagram
    participant User as User
    participant Popup as Extension Popup
    participant Content as Content Script
    participant API as Server API
    participant Gemini as Gemini AI

    User->>Popup: Clicks "Save" on x.com page
    Popup->>Content: Request HTML content
    Content->>Content: Extract main tweet content
    Content-->>Popup: Return parsed content
    Popup->>API: POST /api/articles with content
    API->>Gemini: Summarize content
    Gemini-->>API: Summary
    API-->>Popup: Article saved with summary
```

## Implementation Approach

### 1. Content Script for X.com

Add a content script that runs on x.com pages:
- Registered in `manifest.json` with `content_scripts`
- Extracts tweet content from the page DOM
- Responds to messages from the popup

### 2. Popup Changes

Modify `popup.ts` to:
- Detect when on x.com
- Request content from the content script
- Send content along with URL to the API

### 3. API Changes

Modify the articles API to:
- Accept optional `content` field in the request
- If content is provided, store it as `fullText` and set status to allow immediate summarization
- Add a new endpoint or modify existing to trigger summarization immediately

### 4. Shared Types

Extend `SaveArticleRequest` to include optional content field.

## X.com Content Extraction Strategy

X.com renders content dynamically. The content script will:
1. Find the main tweet article element
2. Extract text content from tweet text elements
3. Extract any quoted tweet content
4. Return combined text suitable for summarization

## Security Considerations

- Content scripts only run on explicitly allowed domains (x.com, twitter.com)
- Content is only sent to the authenticated API endpoint
- No external data exposure
