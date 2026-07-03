#!/bin/bash
set -e

echo "Importing existing Firestore indexes into Terraform state..."

terraform import 'google_firestore_index.composite["daily_digests__4d0c15c7096a3504c5a21eb90dcdb283"]' 'projects/tldl-brain/databases/(default)/collectionGroups/daily_digests/indexes/CICAgJim18AI'
terraform import 'google_firestore_index.composite["rss_feed_entries__773fbb4719c5e9459f7bd1d7fd75fc6b"]' 'projects/tldl-brain/databases/(default)/collectionGroups/rss_feed_entries/indexes/CICAgJjmiNEI'
terraform import 'google_firestore_index.composite["sources__a2742035bead76788516cfd12445bcb5"]' 'projects/tldl-brain/databases/(default)/collectionGroups/sources/indexes/CICAgJjm-tkI'
terraform import 'google_firestore_index.composite["wiki_pages__a6f450df9fa8f4d950e92fa3f6a7edb0"]' 'projects/tldl-brain/databases/(default)/collectionGroups/wiki_pages/indexes/CICAgJj7z4EJ'
terraform import 'google_firestore_index.composite["user_notifications__956cfe19ccc4b60b3d01049ea7597c57"]' 'projects/tldl-brain/databases/(default)/collectionGroups/user_notifications/indexes/CICAgJiUpoMJ'
terraform import 'google_firestore_index.composite["sources__1ef8af10bed89c8267ee1b8aee35a164"]' 'projects/tldl-brain/databases/(default)/collectionGroups/sources/indexes/CICAgJjmiJEJ'
terraform import 'google_firestore_index.composite["job_runs__0c5c5b3da0e685fadba69ea67dc553fe"]' 'projects/tldl-brain/databases/(default)/collectionGroups/job_runs/indexes/CICAgJiUsZIJ'
terraform import 'google_firestore_index.composite["user_articles__529a02e68447fe2b8588c2385e8d7e69"]' 'projects/tldl-brain/databases/(default)/collectionGroups/user_articles/indexes/CICAgLjy8IAK'
terraform import 'google_firestore_index.composite["user_articles__adc59f909d47bcfee62f1a1786e8f1fd"]' 'projects/tldl-brain/databases/(default)/collectionGroups/user_articles/indexes/CICAgOjXh4EK'
terraform import 'google_firestore_index.composite["podcast_scripts__34eb9e32c55b25618e812bf3a133eb75"]' 'projects/tldl-brain/databases/(default)/collectionGroups/podcast_scripts/indexes/CICAgNiroIEK'
terraform import 'google_firestore_index.composite["user_articles__50bbd55db47d1e7130c381fec4711f16"]' 'projects/tldl-brain/databases/(default)/collectionGroups/user_articles/indexes/CICAgLjRyYIK'
terraform import 'google_firestore_index.composite["sources__1e785b64164fcbeec598796228a47064"]' 'projects/tldl-brain/databases/(default)/collectionGroups/sources/indexes/CICAgJjF9oIK'
terraform import 'google_firestore_index.composite["user_articles__c3b3d4d9198300376e1d1fde28bf457b"]' 'projects/tldl-brain/databases/(default)/collectionGroups/user_articles/indexes/CICAgLiIkYMK'
terraform import 'google_firestore_index.composite["sources__aa8df7e073a792eb57458c8afea794b8"]' 'projects/tldl-brain/databases/(default)/collectionGroups/sources/indexes/CICAgNi47sMK'
terraform import 'google_firestore_index.composite["daily_digests__5d21ecd560ddd3e91bc3ad7ad26c0c73"]' 'projects/tldl-brain/databases/(default)/collectionGroups/daily_digests/indexes/CICAgNiav4AL'
terraform import 'google_firestore_index.composite["sources__e2b72d88bd7d1660054973727ba880f1"]' 'projects/tldl-brain/databases/(default)/collectionGroups/sources/indexes/CICAgNjpgYIL'
terraform import 'google_firestore_index.composite["user_notifications__7ae5ec04e75b4dbcd77c92460830e665"]' 'projects/tldl-brain/databases/(default)/collectionGroups/user_notifications/indexes/CICAgJjmnIgL'
terraform import 'google_firestore_index.composite["user_notifications__4a6569babedf2aed3169c5a234ccb5f1"]' 'projects/tldl-brain/databases/(default)/collectionGroups/user_notifications/indexes/CICAgJiH2JAL'

echo "All imports complete!"
