# Design for GCR Authentication Fix

## Problem
The deployment script `scripts/deploy.sh` uses `podman push` to upload container images to `gcr.io/tldl-app/tldl-api`. This fails because Podman lacks the necessary bearer token to authenticate with GCR.

## Solution
1. **GCloud Project Setup**: Ensure `gcloud` is configured with the correct project ID (`tldl-app`).
2. **Podman Authentication**: Use `gcloud auth print-access-token` to provide a login token to Podman for the `gcr.io` registry.
3. **Script Improvement (Optional)**: Add a check in `deploy.sh` to verify authentication or provide a helpful error message if it fails.

## Commands
```bash
gcloud config set project tldl-app
gcloud auth print-access-token | podman login -u oauth2access --password-stdin gcr.io
```
