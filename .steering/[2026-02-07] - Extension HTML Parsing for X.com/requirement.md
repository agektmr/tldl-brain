# Requirement: Extension HTML Parsing for X.com

## Problem

When saving articles from x.com (Twitter) via the extension, the server-side scraper (Puppeteer) cannot access the content because:
1. x.com requires authentication to view full content
2. The user is authenticated in their browser but not on the server

## Solution

Modify the extension to:
1. Detect when the user is on x.com
2. Fetch the HTML content directly from the page (which has the user's authenticated context)
3. Parse the content in the extension
4. Send the parsed content to the server along with the URL
5. The server can then summarize immediately or store the pre-fetched content

## Non-Goals

- Supporting this for all sites (only x.com for now)
- Changing the summarizer batch job (it can still run for non-x.com articles)
