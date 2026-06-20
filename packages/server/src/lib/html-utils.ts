/**
 * Escapes HTML special characters to prevent XSS in server-rendered templates.
 */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Formats a date value (Date, string, or Firestore Timestamp) using the given
 * Intl.DateTimeFormat options. Defaults to short date format.
 */
export function formatDate(
  date: Date | string | { toDate: () => Date },
  options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' },
): string {
  let d: Date;
  if (typeof date === 'string') {
    d = new Date(date);
  } else if ('toDate' in date && typeof date.toDate === 'function') {
    d = date.toDate();
  } else {
    d = date as Date;
  }
  return d.toLocaleDateString('en-US', options);
}
