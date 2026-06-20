# Requirement: Add cleanup job for old podcast episodes

## Goal
Add a job to automatically delete podcast episodes (daily digests) and their associated audio files from Google Cloud Storage if they are older than 30 days.

## Context
The application generates daily podcast digests for users. Over time, these files accumulate in GCS and records in Firestore. To manage storage costs and keep the database clean, we need a periodic cleanup job.

## Functional Requirements
- Identify `daily_digests` records older than 30 days.
- Delete the corresponding audio files from GCS.
- Delete the Firestore records for these digests.
- The job should be runnable manually and scheduled to run daily.
- The job must correctly handle local development (emulator) environments.
