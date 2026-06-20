#!/bin/bash
set -e

# Load .env file if it exists
if [ -f .env ]; then
  export $(grep -v '^#' .env | xargs)
fi

# Configuration
PROJECT_ID="${GOOGLE_CLOUD_PROJECT:-tldl-app}"
REGION="${REGION:-us-central1}"
SUMMARIZER_SA="tldl-summarizer-sa@${PROJECT_ID}.iam.gserviceaccount.com"
PODCASTER_SA="tldl-podcaster-sa@${PROJECT_ID}.iam.gserviceaccount.com"

echo "⏰ Setting up Cloud Scheduler for TLDL jobs"
echo "   Project: ${PROJECT_ID}"
echo "   Region: ${REGION}"
echo ""

# Create Summarizer schedule (every hour)
echo "📅 Creating Summarizer schedule (hourly)..."
gcloud scheduler jobs create http tldl-summarizer-schedule \
  --location ${REGION} \
  --schedule "0 * * * *" \
  --uri "https://${REGION}-run.googleapis.com/apis/run.googleapis.com/v1/namespaces/${PROJECT_ID}/jobs/tldl-summarizer:run" \
  --http-method POST \
  --oauth-service-account-email ${SUMMARIZER_SA} \
  --oauth-token-scope "https://www.googleapis.com/auth/cloud-platform" \
  2>/dev/null || gcloud scheduler jobs update http tldl-summarizer-schedule \
    --location ${REGION} \
    --schedule "0 * * * *" \
    --uri "https://${REGION}-run.googleapis.com/apis/run.googleapis.com/v1/namespaces/${PROJECT_ID}/jobs/tldl-summarizer:run"

# Create Podcaster schedule (every hour - processes users scheduled for that hour)
echo "📅 Creating Podcaster schedule (hourly)..."
gcloud scheduler jobs create http tldl-podcaster-schedule \
  --location ${REGION} \
  --schedule "0 * * * *" \
  --time-zone "UTC" \
  --uri "https://${REGION}-run.googleapis.com/apis/run.googleapis.com/v1/namespaces/${PROJECT_ID}/jobs/tldl-podcaster:run" \
  --http-method POST \
  --oauth-service-account-email ${PODCASTER_SA} \
  --oauth-token-scope "https://www.googleapis.com/auth/cloud-platform" \
  2>/dev/null || gcloud scheduler jobs update http tldl-podcaster-schedule \
    --location ${REGION} \
    --schedule "0 * * * *" \
    --time-zone "UTC" \
    --uri "https://${REGION}-run.googleapis.com/apis/run.googleapis.com/v1/namespaces/${PROJECT_ID}/jobs/tldl-podcaster:run"

# Create Cleanup schedule (daily at 3 AM UTC)
echo "📅 Creating Cleanup schedule (daily at 3 AM UTC)..."
gcloud scheduler jobs create http tldl-cleanup-schedule \
  --location ${REGION} \
  --schedule "0 3 * * *" \
  --time-zone "UTC" \
  --uri "https://${REGION}-run.googleapis.com/apis/run.googleapis.com/v1/namespaces/${PROJECT_ID}/jobs/tldl-cleanup:run" \
  --http-method POST \
  --oauth-service-account-email ${PODCASTER_SA} \
  --oauth-token-scope "https://www.googleapis.com/auth/cloud-platform" \
  2>/dev/null || gcloud scheduler jobs update http tldl-cleanup-schedule \
    --location ${REGION} \
    --schedule "0 3 * * *" \
    --time-zone "UTC" \
    --uri "https://${REGION}-run.googleapis.com/apis/run.googleapis.com/v1/namespaces/${PROJECT_ID}/jobs/tldl-cleanup:run"

echo ""
echo "✅ Scheduler setup complete!"
echo ""
echo "📋 Schedule:"
echo "   • Summarizer: Every hour at :00"
echo "   • Podcaster: Every hour at :00 (processes users based on their configured time)"
echo "   • Cleanup: Every day at 03:00 UTC"
