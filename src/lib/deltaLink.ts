import { handoffFlight } from './aaLink';
import { looksLikeCodeshareNumber, labelCarrier } from './carriers';
import type { SliceItem } from './slices';
import type { AirportLookup, Issue, PassengerCounts, Segment } from './types';

/**
 * Delta's flight-search hand-off, the page Google Flights sends people to.
 *
 * Checked against live delta.com pages on 26 Dec 2026:
 *  - `fareBasis` needs one value per flight, joined by ":". Delta accepts any
 *    placeholder, so the booking class stands in for the real fare code.
 *  - `price` is required but may be 0; Delta then shows a "Fare Change" notice.
 *  - `cabin` applies to the whole link and decides what opens. The booking
 *    class does not, so one link cannot mix cabins between directions.
 */
export const DELTA_SEARCH_BASE = 'https://www.delta.com/flightsearch/search?';

export type DeltaCabin = 'MAIN' | 'DPPS' | 'FIRST' | 'BB1';

export const DELTA_CABINS: { code: DeltaCabin; label: string }[] = [
  { code: 'MAIN', label: 'Main' },
  { code: 'DPPS', label: 'Premium Select' },
  { code: 'FIRST', label: 'First' },
  { code: 'BB1', label: 'Delta One / Business' },
];

export const deltaCabinLabel = (code: DeltaCabin): string =>
  DELTA_CABINS.find((c) => c.code === code)?.label ?? code;

/** Airlines delta.com sells under their own numbers. AF and KL were checked live. */
const DELTA_PARTNERS = new Set(['AF', 'KL', 'VS', 'AM', 'KE', 'LA', 'WS']);
const CHECKED_CARRIERS = new Set(['DL', 'AF', 'KL']);

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const RANK: Record<DeltaCabin, number> = { MAIN: 0, DPPS: 1, FIRST: 2, BB1: 3 };

export type Airline = 'AA' | 'DL';

/** Which airline's site a pasted itinerary belongs on. */
export function detectAirline(segments: Segment[]): Airline {
  const carriers = segments.map((s) => s.carrier.toUpperCase());
  const count = (code: string) => carriers.filter((c) => c === code).length;
  if (count('DL') !== count('AA')) return count('DL') > count('AA') ? 'DL' : 'AA';
  return carriers.some((c) => ['AF', 'KL', 'VS', 'AM', 'KE'].includes(c)) && !count('AA') ? 'DL' : 'AA';
}

export function isDomesticUs(segments: Segment[], lookup: AirportLookup): boolean {
  return segments.every(
    (s) => isUs(lookup(s.origin)?.country) && isUs(lookup(s.destination)?.country),
  );
}
const isUs = (country?: string) => ['US', 'PR', 'VI'].includes(country ?? '');

/** The Delta cabin that matches the cabin shown on a flight. */
export function deltaCabinFor(segment: Segment, lookup: AirportLookup): DeltaCabin {
  if (segment.cabin === 'ECONOMY') return 'MAIN';
  if (segment.carrier.toUpperCase() !== 'DL') {
    // On a partner FIRST opens true first class (La Première), never business.
    return segment.cabin === 'PREMIUM' ? 'DPPS' : segment.cabin === 'FIRST' ? 'FIRST' : 'BB1';
  }
  const cls = segment.bookingClass.toUpperCase();
  const domestic = isDomesticUs([segment], lookup);
  if (segment.cabin === 'PREMIUM') {
    // Delta reuses A, P and G: First at home, Premium Select abroad.
    return domestic && cls && 'APG'.includes(cls) ? 'FIRST' : 'DPPS';
  }
  // Delta One also flies some domestic routes, always in J, C, D, I or Z.
  return !domestic || (cls && 'JCDIZ'.includes(cls)) ? 'BB1' : 'FIRST';
}

export interface DeltaLink {
  url: string;
  cabin: DeltaCabin;
  /** Slices this link covers. */
  slices: number[];
  /** "JFK → LHR → JFK" */
  route: string;
  items: SliceItem[];
}

/** What to pick for one direction on delta.com. */
export interface DeltaDirection {
  route: string;
  /** "DL 215, DL 1588" */
  flights: string;
  cabin: DeltaCabin;
}

/**
 * A trip with different cabins, for picking each one on delta.com.
 *
 * Checked on 27 Dec 2026: no hand-off link can carry two cabins, but a search
 * link opens the flight list, where each direction's cabin is one click. That
 * only works for round trips: with several cities Delta refuses the search or
 * keeps just the last flight. Those open in the highest cabin instead, and
 * Modify → Find Flights then leads to the same list with every city filled in.
 */
export interface DeltaWholeTrip {
  url: string;
  opens: 'list' | 'trip';
  /** Highest cabin of the trip: what every flight shows when it opens as a trip. */
  cabin: DeltaCabin;
  items: SliceItem[];
  directions: DeltaDirection[];
}

export interface DeltaResult {
  ok: boolean;
  links: DeltaLink[];
  /** Only when the cabins differ, next to one link per direction. */
  wholeTrip?: DeltaWholeTrip;
  issues: Issue[];
}

export type DeltaCabinChoice = Partial<Record<number, DeltaCabin>>;

/** Local departure hour as Delta writes it: 23:20 → "11P", 00:15 → "12A". */
export function deltaHour(time: string): string {
  const hour = Number(time.slice(0, 2));
  return `${String(hour % 12 || 12).padStart(2, '0')}${hour < 12 ? 'A' : 'P'}`;
}

function tripType(slices: SliceItem[][]): string {
  if (slices.length === 1) return 'oneWay';
  if (slices.length > 2) return 'multiCity';
  const [out, back] = slices;
  const returns =
    out[0].segment.origin === back[back.length - 1].segment.destination &&
    out[out.length - 1].segment.destination === back[0].segment.origin;
  return returns ? 'roundTrip' : 'multiCity';
}

function buildUrl(slices: SliceItem[][], cabin: DeltaCabin, travellers: number): string {
  const flights = slices.flatMap((slice, trip) => slice.map((item) => ({ item, trip })));
  const cls = ({ segment }: SliceItem) => segment.bookingClass || 'Y';
  const params: [string, string][] = [
    ['cabin', cabin],
    ['paxCount', String(travellers)],
    ['price', '0.00'],
    ['tripType', tripType(slices)],
    ['exitCountry', 'US'],
    ['currencyCd', 'USD'],
    ['fareBasis', flights.map(({ item }) => cls(item)).join(':')],
    ['vendorRedirectFlag', 'true'],
    ...flights.map(({ item, trip }, index): [string, string] => {
      const s = item.segment;
      const { carrier, flightNumber } = handoffFlight(s);
      const [year, month, day] = s.depDate.split('-');
      return [
        `itinSegment[${index}]`,
        [
          trip, cls(item), s.origin, s.destination, carrier, String(Number(flightNumber)),
          MONTHS[Number(month) - 1], day, year, deltaHour(s.depTime),
        ].join(':'),
      ];
    }),
    ['numOfSegments', String(flights.length)],
  ];
  return (
    DELTA_SEARCH_BASE +
    params
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v).replaceAll('%3A', ':')}`)
      .join('&')
  );
}

/** Delta's flight list for a round trip, with nothing chosen yet. */
function buildSearchUrl([out, back]: SliceItem[][], travellers: number): string {
  const date = (slice: SliceItem[]) => {
    const [year, month, day] = slice[0].segment.depDate.split('-');
    return `${month}/${day}/${year}`;
  };
  return (
    `${DELTA_SEARCH_BASE}action=findFlights&tripType=ROUND_TRIP&priceSchedule=PRICE` +
    `&originCity=${encodeURIComponent(out[0].segment.origin)}` +
    `&destinationCity=${encodeURIComponent(out[out.length - 1].segment.destination)}` +
    `&departureDate=${date(out)}&departureTime=AT&returnDate=${date(back)}&returnTime=AT` +
    `&paxCount=${travellers}&searchByCabin=true&cabinFareClass=BE&deltaOnlySearch=false&awardTravel=false`
  );
}

export function buildDeltaLinks(
  slices: SliceItem[][],
  passengers: PassengerCounts,
  lookup: AirportLookup,
  choice: DeltaCabinChoice = {},
): DeltaResult {
  const issues: Issue[] = [];
  const items = slices.flat();
  if (!items.length) return { ok: false, links: [], issues };

  for (const { segment: s } of items) {
    const sent = handoffFlight(s);
    const carrier = sent.carrier.toUpperCase();
    const label = `${sent.carrier} ${sent.flightNumber}`;
    if (!carrier) continue;
    if (carrier !== 'DL' && !DELTA_PARTNERS.has(carrier)) {
      issues.push({
        level: 'error',
        code: 'delta-carrier',
        message: `delta.com does not sell ${label}.`,
        detail: `${labelCarrier(carrier)} is not a Delta partner. Use Delta's own number for this flight, or remove it.`,
        segmentId: s.id,
      });
    } else if (!CHECKED_CARRIERS.has(carrier)) {
      issues.push({
        level: 'warning',
        code: 'delta-partner-unchecked',
        message: `${label}: ${labelCarrier(carrier)} flights have not been tested on delta.com.`,
        detail: 'If the page comes back empty, use the DL number for the same flight.',
        segmentId: s.id,
      });
    } else if (carrier !== 'DL' && looksLikeCodeshareNumber(carrier, sent.flightNumber)) {
      issues.push({
        level: 'warning',
        code: 'delta-partner-unchecked',
        message: `${label} looks like a codeshare number, which delta.com may not know.`,
        detail: 'If the page comes back empty, use the DL number for the same flight.',
        segmentId: s.id,
      });
    }
  }

  // One cabin per direction: the highest one in it, unless the user picked.
  const cabins = slices.map((slice, index) => {
    const own = slice.map((item) => deltaCabinFor(item.segment, lookup));
    const top = own.reduce((a, b) => (RANK[b] > RANK[a] ? b : a));
    const cabin = choice[index] ?? top;
    slice.forEach((item, i) => {
      // First at home feeding Delta One abroad is one normal fare.
      if (own[i] === cabin || (own[i] === 'FIRST' && cabin === 'BB1') || choice[index]) return;
      issues.push({
        level: 'warning',
        code: 'delta-mixed-connection',
        message: `${item.segment.carrier} ${item.segment.flightNumber} is ${deltaCabinLabel(own[i])}, but this link asks for ${deltaCabinLabel(cabin)}.`,
        detail: 'Delta links carry one cabin for the whole journey. Check the cabin of each flight on delta.com.',
        segmentId: item.segment.id,
      });
    });
    return cabin;
  });
  const uniform = new Set(cabins).size === 1;
  const roundTrip = tripType(slices) === 'roundTrip';
  if (!uniform) {
    issues.push({
      level: 'warning',
      code: 'delta-split',
      message: 'Different cabins: a Delta link can only open one.',
      detail: 'The gold button takes you to delta.com to pick each cabin. The separate links open the right cabins, but one-way tickets often cost more than a round trip, and a ticket starting abroad may be priced in local currency.',
    });
  }

  if (slices.length > 5) {
    issues.push({
      level: 'error',
      code: 'too-many-slices',
      message: `${slices.length} separate journeys — a link takes 5 at most.`,
    });
  }
  const travellers =
    passengers.adults + passengers.seniors + passengers.children + passengers.youth + passengers.infants;
  if (travellers < 1 || travellers > 9) {
    issues.push({
      level: 'error',
      code: travellers < 1 ? 'no-passengers' : 'too-many-pax',
      message: travellers < 1 ? 'Add at least one passenger.' : 'One link takes 9 passengers at most.',
    });
  }
  if (travellers > passengers.adults || passengers.lap > 0) {
    issues.push({
      level: 'warning',
      code: 'delta-pax-types',
      message: 'Delta links carry only the number of travellers, not their ages.',
      detail: `This link opens with ${travellers}. Set children, seniors and lap infants on delta.com.`,
    });
  }

  const complete = items.every(
    ({ segment: s }) =>
      s.carrier && s.flightNumber && s.origin && s.destination && s.depDate && s.depTime,
  );
  const ok = complete && !issues.some((issue) => issue.level === 'error');
  if (!ok) return { ok, links: [], issues };

  const groups = uniform ? [slices.map((_, i) => i)] : slices.map((_, i) => [i]);
  const linkFor = (group: number[], cabin: DeltaCabin): DeltaLink => {
    const own = group.map((i) => slices[i]);
    const stops = own.flatMap((slice) => [
      slice[0].segment.origin,
      slice[slice.length - 1].segment.destination,
    ]);
    return {
      url: buildUrl(own, cabin, travellers),
      cabin,
      slices: group,
      route: stops.filter((code, i) => code !== stops[i - 1]).join(' → '),
      items: own.flat(),
    };
  };
  const links = groups.map((group) => linkFor(group, cabins[group[0]]));
  if (uniform) return { ok, links, issues };

  const top = cabins.reduce((a, b) => (RANK[b] > RANK[a] ? b : a));
  const wholeTrip: DeltaWholeTrip = {
    url: roundTrip ? buildSearchUrl(slices, travellers) : buildUrl(slices, top, travellers),
    opens: roundTrip ? 'list' : 'trip',
    cabin: top,
    items,
    directions: links.map(({ route, cabin, items: own }) => ({
      route,
      cabin,
      flights: own
        .map(({ segment }) => handoffFlight(segment))
        .map((f) => `${f.carrier} ${Number(f.flightNumber)}`)
        .join(', '),
    })),
  };
  return { ok, links, wholeTrip, issues };
}
