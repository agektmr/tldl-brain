# Task List

## Current State
- [x] Bug identified and fixed in codebase
- [x] Verified locally that job now attempts production Firestore connection
- [ ] Awaiting redeployment to Cloud Run

## Next Steps
1. [ ] Commit the fix
2. [ ] Redeploy jobs to Cloud Run (`./scripts/deploy.sh` or via Cloud Build)
3. [ ] Trigger the summarizer job manually or wait for Cloud Scheduler
4. [ ] Verify articles are processed correctly
