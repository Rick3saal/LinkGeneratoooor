import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ChecksPanel } from '../components/ChecksPanel';
import { ItineraryPanel } from '../components/ItineraryPanel';
import { LinkPanel } from '../components/LinkPanel';
import { analyze } from '../lib/analyze';
import { parseItinerary } from '../lib/parse';
import { EX1, EX2, EX3, NOW, lookup, options } from './fixtures';

function build(text: string) {
  const parsed = parseItinerary(text, { now: NOW });
  const analysis = analyze(parsed.segments, options, {
    lookup,
    thresholdHours: 24,
    parseIssues: parsed.issues,
    now: NOW,
  });
  return { parsed, analysis };
}

describe('analysis over the real examples', () => {
  it('is buildable with nothing worse than info', () => {
    for (const example of [EX1, EX2, EX3]) {
      const { analysis } = build(example.text);
      expect(analysis.canBuild).toBe(true);
      expect(analysis.counts.error).toBe(0);
      expect(analysis.link.url).toBe(example.url);
    }
  });

  it('flags a mixed cabin without blocking', () => {
    const text = `1 AA 100 J 01DEC JFK LHR 0700 1900 CABIN-BUSINESS
2 AA 101 Y 08DEC LHR JFK 1100 1400 CABIN-ECONOMY`;
    const { analysis } = build(text);
    expect(analysis.canBuild).toBe(true);
    expect(analysis.plan.mixedCabin).toBe(true);
    expect(analysis.issues.map((i) => i.code)).toContain('mixed-cabin');
  });
});

describe('components render', () => {
  it('renders the itinerary, checks and link', () => {
    const { parsed, analysis } = build(EX2.text);
    const noop = () => undefined;

    const html = renderToStaticMarkup(
      <>
        <ItineraryPanel
          plan={analysis.plan}
          airline="AA"
          hasManualSlices={false}
          onPatch={noop}
          onRemove={noop}
          onMove={noop}
          onAdd={noop}
          onResetSlices={noop}
        />
        <ChecksPanel issues={analysis.issues} segments={parsed.segments} />
        <LinkPanel
          analysis={analysis}
          options={options}
          onOptionsChange={noop}
        onAirlineChange={noop}
        onDeltaCabin={noop}
          savedAlternatives={[]}
          onSaveAlternative={noop}
          onRemoveAlternative={noop}
        />
      </>,
    );

    expect(html).toContain('Check the flights');
    expect(html).toContain('Saved links');
    expect(html).toContain('Open on aa.com');
    expect(html).toContain('JFK');
  });

  it('renders every passenger control', () => {
    const { analysis } = build(EX2.text);
    const noop = () => undefined;
    const html = renderToStaticMarkup(
      <LinkPanel
        analysis={analysis}
        options={{ ...options, passengers: { ...options.passengers, adults: 2 } }}
        onOptionsChange={noop}
        onAirlineChange={noop}
        onDeltaCabin={noop}
        savedAlternatives={[]}
        onSaveAlternative={noop}
        onRemoveAlternative={noop}
      />,
    );

    for (const label of ['Adults', 'Seniors', 'Children', 'Youth', 'Infants', 'Lap infants']) {
      expect(html).toContain(label);
    }
    expect(html).toContain('Open on aa.com');
  });

  it('shows the whole-trip link with its steps only when Delta cabins differ', () => {
    const noop = () => undefined;
    const html = (back: string, from = 'LHR') => {
      const parsed = parseItinerary(
        `1 DL 3 Z 01DEC JFK LHR 1120P 1030A CABIN-BUSINESS\n2 DL 2 Y 08DEC ${from} JFK 1010A 224P CABIN-${back}`,
        { now: NOW },
      );
      const analysis = analyze(parsed.segments, options, { lookup, thresholdHours: 24, now: NOW, airline: 'DL' });
      return renderToStaticMarkup(
        <LinkPanel
          analysis={analysis}
          options={options}
          onOptionsChange={noop}
          onAirlineChange={noop}
          onDeltaCabin={noop}
          savedAlternatives={[]}
          onSaveAlternative={noop}
          onRemoveAlternative={noop}
        />,
      );
    };
    const mixed = html('ECONOMY');
    expect(mixed).toContain('One ticket: often cheaper, no link to send');
    // Its own link opens one cabin, so only the two one-way links can be copied.
    expect(mixed.match(/Copy link<\/button>/g)).toHaveLength(2);
    // Delta drops a Trip Summary address within minutes, so it must never be offered as the link.
    expect(mixed).toContain('stops working within about 20 minutes');
    expect(mixed).not.toContain('That is the link to');
    expect(mixed.indexOf('Links to send')).toBeLessThan(mixed.indexOf('One ticket: often cheaper'));
    expect(html('BUSINESS')).not.toContain('Links to send');
    expect(mixed).toContain('Classic');
    expect(mixed).toContain('Open the flight list on delta.com');
    expect(mixed.match(/Open on delta\.com/g)).toHaveLength(2);
    expect(mixed).not.toContain('Find Flights');
    // Returning from another city takes the longer way round.
    const otherCity = html('ECONOMY', 'CDG');
    expect(otherCity).toContain('Open the trip on delta.com');
    expect(otherCity).toContain('Delta opens every flight in Delta One / Business first');
    expect(otherCity).toContain('Find Flights');
    expect(otherCity.match(/Copy link<\/button>/g)).toHaveLength(2);
    expect(html('BUSINESS')).not.toContain('One ticket: often cheaper, no link to send');
    expect(html('BUSINESS')).toContain('Copy link');
  });

  it('renders the codeshare badge and the operating-flight switch', () => {
    const parsed = parseItinerary(
      `1 EI 8812 19JAN JFK LHR 610P 615A¥1 351 7.05 0 N  CABIN-BUSINESS\n*JFK-LHR OPERATED BY /BA CABIN-BUSINESS`,
      { now: NOW },
    );
    const analysis = analyze(parsed.segments, options, {
      lookup,
      thresholdHours: 24,
      parseIssues: parsed.issues,
      now: NOW,
    });
    const noop = () => undefined;
    const html = renderToStaticMarkup(
      <ItineraryPanel
        plan={analysis.plan}
        airline="AA"
        hasManualSlices={false}
        onPatch={noop}
        onRemove={noop}
        onMove={noop}
        onAdd={noop}
        onResetSlices={noop}
      />,
    );

    // The footnote resolves to a code and the row offers a prefilled live search.
    expect(html).toContain('op. BA (British Airways)');
    expect(html).toContain('Search BA schedules');
    expect(html).toContain('google.com/travel/flights?q=Flights');
  });

  it('renders an empty itinerary without crashing', () => {
    const { analysis } = build('');
    const noop = () => undefined;
    const html = renderToStaticMarkup(
      <ItineraryPanel
        plan={analysis.plan}
        airline="AA"
        hasManualSlices={false}
        onPatch={noop}
        onRemove={noop}
        onMove={noop}
        onAdd={noop}
        onResetSlices={noop}
      />,
    );
    expect(html).toContain('No flights yet');
  });
});
