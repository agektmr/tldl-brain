/**
 * Parse `--user <userId>` from process.argv, falling back to JOB_USER_ID env
 * (set by the server when dispatching a job for an authenticated user).
 * Returns undefined when neither is set (cron path — process all users).
 */
export function parseUserArg(argv: readonly string[] = process.argv): string | undefined {
  const i = argv.indexOf('--user');
  const fromArg = i !== -1 ? argv[i + 1] : undefined;
  return fromArg || process.env.JOB_USER_ID || undefined;
}
