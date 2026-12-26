import { describe, expect, it } from 'vitest';
import { analyze } from '../lib/analyze';
import { parseItinerary } from '../lib/parse';
import { DEFAULT_BUILD_OPTIONS } from '../lib/types';
import { lookup, NOW } from './fixtures';

function run(text: string) {
  const parsed = parseItinerary(text, { now: NOW });
  return analyze(parsed.segments, DEFAULT_BUILD_OPTIONS, {
    lookup,
    thresholdHours: 4,
    parseIssues: parsed.issues,
    now: NOW,
  });
}

describe('overlapping flights', () => {
  it('blocks the hand-off when a flight leaves before the previous one lands', () => {
    const analysis = run(
      '1 AA 100I 10MAR JFK LHR 700P 700A\n2 AA 101I 10MAR LHR JFK 900P 1159P',
    );
    expect(analysis.issues.find((i) => i.code === 'overlap')?.level).toBe('error');
    expect(analysis.canBuild).toBe(false);
  });

  it('allows the same trip once the dates work', () => {
    const analysis = run(
      '1 AA 100I 10MAR JFK LHR 700P 700A\n2 AA 101I 11MAR LHR JFK 900P 1159P',
    );
    expect(analysis.issues.some((i) => i.code === 'overlap')).toBe(false);
    expect(analysis.canBuild).toBe(true);
  });

  it('only warns when the landing time is an estimate', () => {
    const parsed = parseItinerary(
      '1 AA 100I 10MAR JFK LHR 700P 700A\n2 AA 101I 10MAR LHR JFK 730P 1159P',
      { now: NOW },
    );
    const segments = parsed.segments.map((s, i) => (i === 0 ? { ...s, arrTime: '' } : s));
    const analysis = analyze(segments, DEFAULT_BUILD_OPTIONS, { lookup, thresholdHours: 4, now: NOW });
    expect(analysis.issues.find((i) => i.code === 'overlap')?.level).toBe('warning');
    expect(analysis.canBuild).toBe(true);
  });
});
