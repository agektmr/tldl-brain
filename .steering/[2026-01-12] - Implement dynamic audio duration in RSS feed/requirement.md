# Requirement: Implement Dynamic Audio Duration in RSS Feed

## Objective
Fix the issue where all podcast episodes show a duration of 5 minutes (300 seconds) in podcast players like YouTube Music. The duration should reflect the actual length of the generated audio file.

## Specific Requirements
1. Calculate the actual duration of the generated MP3 audio in the podcaster job.
2. Store the duration in the `daily_digests` collection in Firestore.
3. Update the RSS feed generation to use the stored duration for each episode.
4. Provide a fallback duration (300s) for older episodes that don't have the duration stored.
