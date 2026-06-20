import { createHash } from 'crypto';

/**
 * Common tracking parameters to remove during URL normalization.
 */
export const TRACKING_PARAMS = [
  // Google Analytics / Ads
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'gclid',
  'gclsrc',
  // Facebook
  'fbclid',
  'fb_action_ids',
  'fb_action_types',
  'fb_source',
  'fb_ref',
  // Microsoft
  'msclkid',
  // Twitter
  'twclid',
  // General
  'ref',
  'source',
  'mc_cid',
  'mc_eid',
  '_ga',
  '_gl',
  'yclid',
  'zanpid',
  'dclid',
];

/**
 * Normalizes a URL for deduplication purposes.
 *
 * Normalization rules:
 * 1. Convert protocol to https
 * 2. Lowercase hostname
 * 3. Remove default ports (80, 443)
 * 4. Remove trailing slash from path (unless root)
 * 5. Remove tracking parameters
 * 6. Remove fragments (#)
 * 7. Sort remaining query parameters alphabetically
 */
export function normalizeUrl(url: string): string {
  const parsed = new URL(url);

  // Convert to https
  parsed.protocol = 'https:';

  // Hostname is already lowercased by URL parser

  // Remove default ports
  if (parsed.port === '80' || parsed.port === '443') {
    parsed.port = '';
  }

  // Remove trailing slash from path (unless root path)
  if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
    parsed.pathname = parsed.pathname.slice(0, -1);
  }

  // Remove tracking parameters
  for (const param of TRACKING_PARAMS) {
    parsed.searchParams.delete(param);
  }

  // Sort remaining query parameters
  parsed.searchParams.sort();

  // Remove fragment
  parsed.hash = '';

  return parsed.toString();
}

/**
 * Creates a SHA-256 hash of a URL for efficient Firestore lookups.
 */
export function hashUrl(url: string): string {
  return createHash('sha256').update(url).digest('hex');
}

/**
 * Result of extracting a canonical URL from a page.
 */
export interface CanonicalUrlResult {
  canonicalUrl: string;
  source: 'link-rel-canonical' | 'og-url' | 'normalized';
}

/**
 * Determines the canonical URL from scraped page data.
 * Priority: <link rel="canonical"> > <meta property="og:url"> > normalized submitted URL
 */
export function resolveCanonicalUrl(
  submittedUrl: string,
  linkCanonical?: string,
  ogUrl?: string
): CanonicalUrlResult {
  // Try <link rel="canonical"> first
  if (linkCanonical) {
    try {
      const normalized = normalizeUrl(linkCanonical);
      return { canonicalUrl: normalized, source: 'link-rel-canonical' };
    } catch {
      // Invalid URL, fall through
    }
  }

  // Try <meta property="og:url">
  if (ogUrl) {
    try {
      const normalized = normalizeUrl(ogUrl);
      return { canonicalUrl: normalized, source: 'og-url' };
    } catch {
      // Invalid URL, fall through
    }
  }

  // Fall back to normalized submitted URL
  return {
    canonicalUrl: normalizeUrl(submittedUrl),
    source: 'normalized',
  };
}

/**
 * Generates a URL-safe slug from a title and urlHash.
 * Lowercase, replace non-alphanumeric with hyphens, collapse, truncate to 60 chars,
 * append first 8 chars of urlHash for uniqueness.
 */
export function generateSlug(title: string, urlHash: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  const suffix = urlHash.slice(0, 8);
  return base ? `${base}-${suffix}` : suffix;
}

/**
 * Returns a GCS object path for a summary markdown file.
 * Format: {domain}/{slug}.md (e.g. example-com/my-article-a1b2c3d4.md)
 */
export function summaryGcsPath(hostname: string, slug: string): string {
  const domain = hostname.replace(/\./g, '-');
  return `${domain}/${slug}.md`;
}
