/**
 * Parse `--user <userId>` from process.argv, falling back to FORCE_USER_ID env.
 * Returns undefined when neither is set.
 */
export function parseUserArg(argv: readonly string[] = process.argv): string | undefined {
  const i = argv.indexOf('--user');
  const fromArg = i !== -1 ? argv[i + 1] : undefined;
  return fromArg || process.env.FORCE_USER_ID || undefined;
}
