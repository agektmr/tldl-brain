#!/bin/bash
set -e

# Load .env file if it exists (may be a named pipe from 1Password)
if [ -e .env ]; then
  ENV_CONTENTS="$(cat .env)"
  set +e
  set -a
  eval "$ENV_CONTENTS"
  set +a
  set -e
fi

# Add local and mise installation paths to PATH
export PATH="$HOME/.local/share/mise/shims:$HOME/.local/share/mise/installs/pnpm/latest:$HOME/.local/share/mise/installs/pnpm/latest/bin:$PATH"

# Configuration
PROJECT_ID="${GOOGLE_CLOUD_PROJECT:-tldl-app}"
REGION="${REGION:-us-central1}"
API_IMAGE="gcr.io/${PROJECT_ID}/tldl-api"
JOBS_IMAGE="gcr.io/${PROJECT_ID}/tldl-jobs"

echo "🚀 Deploying TLDL to Google Cloud Run"
echo "   Project: ${PROJECT_ID}"
echo "   Region: ${REGION}"
echo ""

# Build packages locally first (extremely fast, avoids OOM under emulation)
echo "📦 Building monorepo packages locally..."
PNPM_CMD="pnpm"
if ! command -v pnpm &> /dev/null; then
  if [ -f "$HOME/.local/share/mise/installs/pnpm/latest/pnpm" ]; then
    PNPM_CMD="$HOME/.local/share/mise/installs/pnpm/latest/pnpm"
  elif [ -f "$HOME/.local/share/mise/installs/pnpm/latest/bin/pnpm" ]; then
    PNPM_CMD="$HOME/.local/share/mise/installs/pnpm/latest/bin/pnpm"
  else
    echo "⚠️  pnpm command not found, trying npx pnpm"
    PNPM_CMD="npx pnpm"
  fi
fi
$PNPM_CMD build

# Authenticate podman with gcr.io using a fresh access token
echo "🔐 Authenticating Podman with Google Container Registry..."
gcloud auth print-access-token --quiet | podman login -u oauth2accesstoken --password-stdin https://gcr.io

# Build and push API
echo "📦 Building API image..."
podman build --platform linux/amd64 -t ${API_IMAGE}:latest -f packages/server/Dockerfile .
podman push ${API_IMAGE}:latest

# Build and push Jobs
echo "📦 Building Jobs image..."
podman build --platform linux/amd64 -t ${JOBS_IMAGE}:latest -f packages/jobs/Dockerfile .
podman push ${JOBS_IMAGE}:latest

# Deploy API service
APP_BASE_URL="${APP_BASE_URL:?APP_BASE_URL must be set in .env}"
ENCRYPTION_KEY="${ENCRYPTION_KEY:?ENCRYPTION_KEY must be set in .env (openssl rand -base64 32)}"
echo "🚀 Deploying API service..."
echo "📍 APP_BASE_URL: ${APP_BASE_URL}"
gcloud run deploy tldl-api \
  --image ${API_IMAGE}:latest \
  --region ${REGION} \
  --platform managed \
  --allow-unauthenticated \
  --set-env-vars "GOOGLE_CLOUD_PROJECT=${PROJECT_ID},APP_BASE_URL=${APP_BASE_URL},ENCRYPTION_KEY=${ENCRYPTION_KEY}"

API_URL=$(gcloud run services describe tldl-api --region ${REGION} --format 'value(status.url)')
echo "✅ API deployed: ${API_URL}"

# Deploy Summarizer job
echo "🚀 Deploying Summarizer job..."
if gcloud run jobs describe tldl-summarizer --region ${REGION} &>/dev/null; then
  echo "   ⚠️  Job already exists, updating..."
  gcloud run jobs update tldl-summarizer \
    --image ${JOBS_IMAGE}:latest \
    --region ${REGION} \
    --set-env-vars "GOOGLE_CLOUD_PROJECT=${PROJECT_ID},ENCRYPTION_KEY=${ENCRYPTION_KEY}" \
    --command "node" \
    --args "packages/jobs/dist/summarizer.js"
else
  gcloud run jobs create tldl-summarizer \
    --image ${JOBS_IMAGE}:latest \
    --region ${REGION} \
    --set-env-vars "GOOGLE_CLOUD_PROJECT=${PROJECT_ID},ENCRYPTION_KEY=${ENCRYPTION_KEY}" \
    --command "node" \
    --args "packages/jobs/dist/summarizer.js" \
    --memory 2Gi \
    --cpu 2 \
    --max-retries 1 \
    --task-timeout 30m
fi

# Deploy Podcaster job
echo "🚀 Deploying Podcaster job..."
if gcloud run jobs describe tldl-podcaster --region ${REGION} &>/dev/null; then
  echo "   ⚠️  Job already exists, updating..."
  gcloud run jobs update tldl-podcaster \
    --image ${JOBS_IMAGE}:latest \
    --region ${REGION} \
    --set-env-vars "GOOGLE_CLOUD_PROJECT=${PROJECT_ID},ENCRYPTION_KEY=${ENCRYPTION_KEY}" \
    --command "node" \
    --args "packages/jobs/dist/podcaster.js"
else
  gcloud run jobs create tldl-podcaster \
    --image ${JOBS_IMAGE}:latest \
    --region ${REGION} \
    --set-env-vars "GOOGLE_CLOUD_PROJECT=${PROJECT_ID},ENCRYPTION_KEY=${ENCRYPTION_KEY}" \
    --command "node" \
    --args "packages/jobs/dist/podcaster.js" \
    --memory 4Gi \
    --cpu 2 \
    --max-retries 1 \
    --task-timeout 60m
fi

# Deploy Cleanup job
echo "🚀 Deploying Cleanup job..."
if gcloud run jobs describe tldl-cleanup --region ${REGION} &>/dev/null; then
  echo "   ⚠️  Job already exists, updating..."
  gcloud run jobs update tldl-cleanup \
    --image ${JOBS_IMAGE}:latest \
    --region ${REGION} \
    --set-env-vars "GOOGLE_CLOUD_PROJECT=${PROJECT_ID}" \
    --command "node" \
    --args "packages/jobs/dist/cleanup.js"
else
  gcloud run jobs create tldl-cleanup \
    --image ${JOBS_IMAGE}:latest \
    --region ${REGION} \
    --set-env-vars "GOOGLE_CLOUD_PROJECT=${PROJECT_ID}" \
    --command "node" \
    --args "packages/jobs/dist/cleanup.js" \
    --memory 512Mi \
    --cpu 1 \
    --max-retries 1 \
    --task-timeout 10m
fi

# Allow the API service account to invoke the summarizer and podcaster jobs
# (used by the "Run now" buttons on the dashboard, which call run.googleapis.com).
echo ""
echo "🔐 Granting roles/run.invoker to the API service account on jobs..."
API_SA=$(gcloud run services describe tldl-api --region ${REGION} --format 'value(spec.template.spec.serviceAccountName)' 2>/dev/null || true)
if [ -z "${API_SA}" ]; then
  PROJECT_NUMBER=$(gcloud projects describe ${PROJECT_ID} --format='value(projectNumber)')
  API_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"
  echo "   (no custom SA on tldl-api; using default ${API_SA})"
fi
for JOB in tldl-summarizer tldl-podcaster; do
  gcloud run jobs add-iam-policy-binding ${JOB} \
    --region ${REGION} \
    --member "serviceAccount:${API_SA}" \
    --role "roles/run.invoker" \
    >/dev/null
  echo "   ✓ ${API_SA} can invoke ${JOB}"
done

echo ""
echo "✅ Deployment complete!"
echo ""
echo "📋 Next steps:"
echo "   1. Set up Cloud Scheduler for jobs:"
echo "      • Summarizer: every hour"
echo "      • Podcaster: every hour"
echo ""
echo "   2. Update extension API_BASE_URL to: ${API_URL}"
