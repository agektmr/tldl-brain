# Design: Dynamic Audio Duration Calculation

## Technical Decisions

### 1. Metadata Extraction
- Integrated the `music-metadata` library into the `@tldl/jobs` package.
- This library allows parsing the audio buffer directly to extract the `format.duration` property without needing to write the file to disk first.

### 2. Schema Update
- Added an optional `duration` field (number, in seconds) to the `DailyDigest` interface in `@tldl/shared`.
- This ensures that the duration is persisted alongside other digest metadata.

### 3. RSS Feed Integration
- Modified the RSS feed route in the API to read the `duration` field from the digest document.
- Used `Math.round()` to ensure the duration is an integer, as required by the `<itunes:duration>` tag.
- Implemented a fallback to 300 seconds for backward compatibility.

## Rationale
- Using a dedicated metadata library is more reliable than estimating duration based on word count.
- Storing the duration at generation time (in the podcaster job) is more efficient than calculating it on every RSS feed request.
