import type { DailyDigest } from './types.js';

function formatTranscriptSlug(date: string, index: number): string {
  return index > 1 ? `${date}-${index}` : date;
}

/**
 * Returns the transcript URL slug for a digest.
 * - First episode of a day: "YYYY-MM-DD"
 * - Subsequent episodes: "YYYY-MM-DD-2", "YYYY-MM-DD-3", etc.
 */
export function getTranscriptSlug(digest: DailyDigest): string {
  return formatTranscriptSlug(digest.date, digest.index || 1);
}

/**
 * Parses a transcript slug into date and index.
 * "2026-03-28" → { date: "2026-03-28", index: 1 }
 * "2026-03-28-2" → { date: "2026-03-28", index: 2 }
 */
export function parseTranscriptSlug(slug: string): { date: string; index: number } {
  // Match YYYY-MM-DD optionally followed by -N
  const match = slug.match(/^(\d{4}-\d{2}-\d{2})(?:-(\d+))?$/);
  if (!match) {
    return { date: slug, index: 1 };
  }
  return {
    date: match[1],
    index: match[2] ? parseInt(match[2], 10) : 1,
  };
}

/**
 * Given a list of digests (sorted by createdAt desc), assigns transcript slugs
 * by computing indices for dates that appear more than once.
 * Returns a Map from digest id to slug.
 */
export function buildTranscriptSlugMap(digests: DailyDigest[]): Map<string, string> {
  // Group by date, preserving createdAt order (ascending within each date)
  const byDate = new Map<string, DailyDigest[]>();
  for (const d of digests) {
    const group = byDate.get(d.date) || [];
    group.push(d);
    byDate.set(d.date, group);
  }

  const slugMap = new Map<string, string>();
  for (const [date, group] of byDate) {
    // Sort by createdAt ascending so first created = index 1
    // Handle both Date objects and Firestore Timestamps (which have toDate())
    group.sort((a, b) => {
      const aDate = a.createdAt instanceof Date ? a.createdAt : (a.createdAt as any)?.toDate?.();
      const bDate = b.createdAt instanceof Date ? b.createdAt : (b.createdAt as any)?.toDate?.();
      return (aDate?.getTime() || 0) - (bDate?.getTime() || 0);
    });

    if (group.length === 1) {
      slugMap.set(group[0].id, getTranscriptSlug(group[0]));
    } else {
      for (let i = 0; i < group.length; i++) {
        const idx = group[i].index || (i + 1);
        slugMap.set(group[i].id, formatTranscriptSlug(date, idx));
      }
    }
  }

  return slugMap;
}
