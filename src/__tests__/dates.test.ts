import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AA_METASEARCH_BASE } from '../lib/aaLink';
import { loadAlternatives, storeAlternatives } from '../lib/alternatives';
import { analyze } from '../lib/analyze';
import { BOOKING_WINDOW_DAYS } from '../lib/checks';
import { parseItinerary } from '../lib/parse';
import { EXAMPLES, examplesFor } from '../lib/samples';
import { DEFAULT_BUILD_OPTIONS } from '../lib/types';
import { lookup } from './fixtures';

function run(text: string, now: Date) {
  const parsed = parseItinerary(text, { now });
  return analyze(parsed.segments, DEFAULT_BUILD_OPTIONS, {
    lookup,
    thresholdHours: 4,
    parseIssues: parsed.issues,
    now,
  });
}
const codes = (a: ReturnType<typeof run>) => a.issues.map((i) => i.code);
const DEC26 = new Date('2026-12-26T12:00:00Z');

describe('dates', () => {
  it('blocks a date that does not exist instead of rolling it over', () => {
    for (const date of ['30FEB', '31APR', '29FEB']) {
      const analysis = run(`1 AA 100I ${date} JFK LHR 700P 700A`, DEC26);
      expect(codes(analysis)).toContain('impossible-date');
      expect(analysis.canBuild).toBe(false);
    }
    expect(run('1 AA 100I 28FEB JFK LHR 700P 700A', DEC26).canBuild).toBe(true);
  });

  it('warns past the booking window without blocking', () => {
    const far = run('1 AA 100I 16DEC JFK LHR 700P 700A', DEC26);
    expect(codes(far)).toContain('too-far-ahead');
    expect(far.canBuild).toBe(true);
    // 331 days after 26 Dec 2026 is 22 Nov 2027
    expect(BOOKING_WINDOW_DAYS).toBe(331);
    expect(codes(run('1 AA 100I 22NOV JFK LHR 700P 700A', DEC26))).not.toContain('too-far-ahead');
    expect(codes(run('1 AA 100I 23NOV JFK LHR 700P 700A', DEC26))).toContain('too-far-ahead');
  });
});

describe('examples', () => {
  it('are always bookable, whatever day the app is opened', () => {
    for (let day = 0; day < 366; day++) {
      const now = new Date(Date.UTC(2026, 11, 26 + day, 12));
      for (const example of examplesFor(now)) {
        const analysis = run(example.text, now);
        const found = codes(analysis);
        const where = `${example.label} on ${now.toISOString().slice(0, 10)}`;
        expect(analysis.canBuild, where).toBe(true);
        expect(found, where).not.toContain('too-far-ahead');
        expect(found, where).not.toContain('past-date');
      }
    }
  });

  it('keep the recorded dates while those are on sale', () => {
    expect(examplesFor(new Date('2026-10-22T09:00:00Z'))).toEqual(EXAMPLES);
  });
});

describe('saved links', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
      },
    });
  });
  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'localStorage');
  });

  const saved = { id: 'a', label: 'One', summary: 'AA 100', url: `${AA_METASEARCH_BASE}x` };

  it('survive a reload', () => {
    storeAlternatives([saved]);
    expect(loadAlternatives()).toEqual([saved]);
  });

  it('ignore damaged data and links that are not ours', () => {
    storeAlternatives([saved, { ...saved, id: 'b', url: 'javascript:alert(1)' }]);
    expect(loadAlternatives()).toEqual([saved]);
    store.forEach((_, key) => store.set(key, '{nope'));
    expect(loadAlternatives()).toEqual([]);
  });

  it('do not break the app when storage is blocked', () => {
    Reflect.deleteProperty(globalThis, 'localStorage');
    expect(loadAlternatives()).toEqual([]);
    expect(() => storeAlternatives([saved])).not.toThrow();
  });
});
