# Requirement: Investigate Deployment Issue with Constants

The user made changes to `packages/shared/src/constants.ts` to reduce the podcast chunk duration from 3 minutes to 1 minute, but the changes don't seem to take effect on deploy.

## Goals
1. Identify why the changes are not reflected in the deployed application.
2. Fix the hardcoded duration values in the LLM prompts.
3. Ensure that the "1 minute" target is accurately reflected in both English and Japanese.
4. Verify the build and deployment process.
