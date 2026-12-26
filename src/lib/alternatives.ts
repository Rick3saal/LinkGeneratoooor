import { AA_METASEARCH_BASE, handoffFlight } from './aaLink';
import { DELTA_SEARCH_BASE } from './deltaLink';
import type { SliceItem } from './slices';

export interface LinkAlternativeDraft {
  label: string;
  summary: string;
  url: string;
}

export interface SavedLinkAlternative extends LinkAlternativeDraft {
  id: string;
}

/** A compact snapshot of the actual carrier/flight values sent in the link. */
export function summarizeAlternative(items: SliceItem[]): string {
  return items
    .map(({ segment }) => {
      const flight = handoffFlight(segment);
      const route = `${segment.origin || '???'}–${segment.destination || '???'}`;
      const date = segment.depDate ? ` ${segment.depDate}` : '';
      return `${flight.carrier} ${flight.flightNumber} ${route}${date}`;
    })
    .join(' · ');
}

const STORAGE_KEY = 'el3asool.scoop.alternatives.v1';

function isSaved(value: unknown): value is SavedLinkAlternative {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === 'string' &&
    typeof v.label === 'string' &&
    typeof v.summary === 'string' &&
    // the panel renders this as a clickable link, so accept nothing but our own
    typeof v.url === 'string' &&
    (v.url.startsWith(AA_METASEARCH_BASE) || v.url.startsWith(DELTA_SEARCH_BASE))
  );
}

/** Saved links from an earlier visit. Anything unreadable is ignored. */
export function loadAlternatives(): SavedLinkAlternative[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isSaved) : [];
  } catch {
    return [];
  }
}

export function storeAlternatives(alternatives: SavedLinkAlternative[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(alternatives));
  } catch {
    /* storage blocked or full: links still work until the page closes */
  }
}
