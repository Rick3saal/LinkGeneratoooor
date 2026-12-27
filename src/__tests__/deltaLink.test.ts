import { describe, expect, it } from 'vitest';
import { analyze } from '../lib/analyze';
import { deltaCabinFor, deltaHour, detectAirline, DELTA_SEARCH_BASE, type DeltaCabinChoice } from '../lib/deltaLink';
import { parseItinerary } from '../lib/parse';
import { DEFAULT_BUILD_OPTIONS, type PassengerCounts } from '../lib/types';
import { lookup } from './fixtures';

const now = new Date('2026-12-26T12:00:00Z');

function delta(text: string, extra: { pax?: Partial<PassengerCounts>; cabins?: DeltaCabinChoice } = {}) {
  const parsed = parseItinerary(text, { now });
  return analyze(
    parsed.segments,
    { ...DEFAULT_BUILD_OPTIONS, passengers: { ...DEFAULT_BUILD_OPTIONS.passengers, ...extra.pax } },
    { lookup, thresholdHours: 4, now, airline: 'DL', deltaCabins: extra.cabins, parseIssues: parsed.issues },
  );
}
const codes = (a: ReturnType<typeof delta>) => a.issues.map((i) => i.code);
const link = (query: string) => DELTA_SEARCH_BASE + query;

// Each of these opened the right flights and cabin on delta.com on 26 Dec 2026.
describe('links confirmed on delta.com', () => {
  const cases: [string, string, string][] = [
    [
      'Delta One, one way',
      '1 DL 3 Z 16MAR JFK LHR 1120P 1030A CABIN-BUSINESS',
      'cabin=BB1&paxCount=1&price=0.00&tripType=oneWay&exitCountry=US&currencyCd=USD&fareBasis=Z&vendorRedirectFlag=true&itinSegment%5B0%5D=0:Z:JFK:LHR:DL:3:MAR:16:2027:11P&numOfSegments=1',
    ],
    [
      'domestic First',
      '1 DL 1714 F 20MAR LAX SEA 959A 1254P CABIN-FIRST',
      'cabin=FIRST&paxCount=1&price=0.00&tripType=oneWay&exitCountry=US&currencyCd=USD&fareBasis=F&vendorRedirectFlag=true&itinSegment%5B0%5D=0:F:LAX:SEA:DL:1714:MAR:20:2027:09A&numOfSegments=1',
    ],
    [
      'Premium Select',
      '1 DL 3 P 16MAR JFK LHR 1120P 1030A CABIN-PREMIUM ECONOMY',
      'cabin=DPPS&paxCount=1&price=0.00&tripType=oneWay&exitCountry=US&currencyCd=USD&fareBasis=P&vendorRedirectFlag=true&itinSegment%5B0%5D=0:P:JFK:LHR:DL:3:MAR:16:2027:11P&numOfSegments=1',
    ],
    [
      'connection, one fare code per flight',
      '1 DL 2164 Y 17MAR RDU DTW 1259P 249P CABIN-ECONOMY\n2 DL 944 Y 17MAR DTW SEA 428P 630P CABIN-ECONOMY',
      'cabin=MAIN&paxCount=1&price=0.00&tripType=oneWay&exitCountry=US&currencyCd=USD&fareBasis=Y:Y&vendorRedirectFlag=true&itinSegment%5B0%5D=0:Y:RDU:DTW:DL:2164:MAR:17:2027:12P&itinSegment%5B1%5D=0:Y:DTW:SEA:DL:944:MAR:17:2027:04P&numOfSegments=2',
    ],
    [
      'round trip',
      '1 DL 3 Z 16MAR JFK LHR 1120P 1030A CABIN-BUSINESS\n2 DL 2 Z 23MAR LHR JFK 1010A 224P CABIN-BUSINESS',
      'cabin=BB1&paxCount=1&price=0.00&tripType=roundTrip&exitCountry=US&currencyCd=USD&fareBasis=Z:Z&vendorRedirectFlag=true&itinSegment%5B0%5D=0:Z:JFK:LHR:DL:3:MAR:16:2027:11P&itinSegment%5B1%5D=1:Z:LHR:JFK:DL:2:MAR:23:2027:10A&numOfSegments=2',
    ],
    [
      'multi-city',
      '1 DL 713 Y 16MAR JFK LAX 815A 1134A CABIN-ECONOMY\n2 DL 1714 Y 20MAR LAX SEA 959A 1254P CABIN-ECONOMY',
      'cabin=MAIN&paxCount=1&price=0.00&tripType=multiCity&exitCountry=US&currencyCd=USD&fareBasis=Y:Y&vendorRedirectFlag=true&itinSegment%5B0%5D=0:Y:JFK:LAX:DL:713:MAR:16:2027:08A&itinSegment%5B1%5D=1:Y:LAX:SEA:DL:1714:MAR:20:2027:09A&numOfSegments=2',
    ],
    [
      'Air France, business',
      '1 AF 1 J 16MAR JFK CDG 530P 545A CABIN-BUSINESS',
      'cabin=BB1&paxCount=1&price=0.00&tripType=oneWay&exitCountry=US&currencyCd=USD&fareBasis=J&vendorRedirectFlag=true&itinSegment%5B0%5D=0:J:JFK:CDG:AF:1:MAR:16:2027:05P&numOfSegments=1',
    ],
  ];
  it.each(cases)('%s', (_, text, query) => {
    const analysis = delta(text);
    expect(analysis.canBuild).toBe(true);
    expect(analysis.deltaLinks.map((l) => l.url)).toEqual([link(query)]);
  });
});

describe('Delta cabins', () => {
  const cabin = (text: string) => deltaCabinFor(parseItinerary(text, { now }).segments[0], lookup);
  it('reads Delta class letters, not American ones', () => {
    expect(cabin('1 DL 3 Z 16MAR JFK LHR 1120P 1030A')).toBe('BB1');
    expect(cabin('1 DL 3 A 16MAR JFK LHR 1120P 1030A')).toBe('DPPS');
    expect(cabin('1 DL 1714 A 20MAR LAX SEA 959A 1254P')).toBe('FIRST');
    expect(cabin('1 DL 713 J 16MAR JFK LAX 815A 1134A')).toBe('BB1');
    expect(cabin('1 DL 1714 T 20MAR LAX SEA 959A 1254P')).toBe('MAIN');
  });

  it('reads partner letters, and the class in an additional block', () => {
    expect(cabin('1 DL 3 W 16MAR JFK LHR 1120P 1030A')).toBe('MAIN'); // Comfort, not premium
    expect(cabin('1 AF 1 A 16MAR JFK CDG 530P 545A')).toBe('DPPS');
    expect(cabin('1 AF 1 Z 16MAR JFK CDG 530P 545A')).toBe('BB1');
    expect(cabin('1 DL 3 16MAR JFK LHR 1120P 1030A\n<--additional-->\n1 DL 3Z 16MAR')).toBe('BB1');
  });

  it('follows the cabin written on the row over the class letter', () => {
    expect(cabin('1 DL 3 Z 16MAR JFK LHR 1120P 1030A CABIN-ECONOMY')).toBe('MAIN');
  });

  it('never sends partner business as first class', () => {
    expect(cabin('1 AF 1 J 16MAR JFK CDG 530P 545A CABIN-BUSINESS')).toBe('BB1');
  });

  it('gives one link per direction when the cabins differ, with a warning', () => {
    const text =
      '1 DL 3 Z 16MAR JFK LHR 1120P 1030A CABIN-BUSINESS\n2 DL 2 Y 23MAR LHR JFK 1010A 224P CABIN-ECONOMY';
    const analysis = delta(text);
    expect(analysis.deltaLinks.map((l) => [l.route, l.cabin])).toEqual([
      ['JFK → LHR', 'BB1'],
      ['LHR → JFK', 'MAIN'],
    ]);
    expect(analysis.deltaLinks.every((l) => l.url.includes('tripType=oneWay') && l.url.includes('=0:'))).toBe(true);
    expect(codes(analysis)).toContain('delta-split');
    const same = delta(text, { cabins: { 1: 'BB1' } });
    expect(same.deltaLinks).toHaveLength(1);
    expect(same.deltaLinks[0].url).toContain('tripType=roundTrip');
  });

  it('opens the flight list for a round trip with different cabins', () => {
    const trip = (out: string, back: string, extra = {}) =>
      delta(`1 DL 182 Z 05APR JFK FCO 400P 635A CABIN-${out}\n2 DL 183 Y 19APR FCO JFK 845A 1230P CABIN-${back}`, extra);
    const mixed = trip('BUSINESS', 'ECONOMY');
    expect(mixed.deltaLinks).toHaveLength(2);
    // This exact link gave Delta One out and Main back on delta.com on 27 Dec 2026.
    expect(mixed.deltaWholeTrip?.url).toBe(
      link(
        'action=findFlights&tripType=ROUND_TRIP&priceSchedule=PRICE&originCity=JFK&destinationCity=FCO&departureDate=04/05/2027&departureTime=AT&returnDate=04/19/2027&returnTime=AT&paxCount=1&searchByCabin=true&cabinFareClass=BE&deltaOnlySearch=false&awardTravel=false',
      ),
    );
    expect(mixed.deltaWholeTrip?.directions).toEqual([
      { route: 'JFK → FCO', flights: 'DL 182', cabin: 'BB1' },
      { route: 'FCO → JFK', flights: 'DL 183', cabin: 'MAIN' },
    ]);
    expect(trip('BUSINESS', 'ECONOMY', { pax: { adults: 2 } }).deltaWholeTrip?.url).toContain('paxCount=2');
    // One link already does the job.
    expect(trip('BUSINESS', 'BUSINESS').deltaWholeTrip).toBeUndefined();
  });

  it('searches the ends of the trip, not the connections', () => {
    const url = delta(
      '1 DL 8706 Z 26MAY MIA CDG 1050P 150P CABIN-BUSINESS\n2 DL 8280 Z 27MAY CDG ATH 645P 1100P CABIN-BUSINESS\n' +
        '3 DL 8628 Y 06JUN ATH CDG 630A 910A CABIN-ECONOMY\n4 DL 8699 Y 06JUN CDG MIA 120P 515P CABIN-ECONOMY',
    ).deltaWholeTrip!.url;
    expect(url).toContain('originCity=MIA&destinationCity=ATH&departureDate=05/26/2027');
    expect(url).toContain('returnDate=06/06/2027');
  });

  it('opens the trip in the highest cabin when the return starts in another city', () => {
    const out = '1 DL 182 Z 05APR JFK FCO 400P 635A CABIN-BUSINESS\n';
    const mixed = delta(`${out}2 DL 219 V 19APR CDG JFK 930A 1148A CABIN-ECONOMY`);
    expect(mixed.deltaLinks).toHaveLength(2);
    expect(mixed.deltaWholeTrip).toMatchObject({
      opens: 'trip',
      cabin: 'BB1',
      directions: [
        { route: 'JFK → FCO', flights: 'DL 182', cabin: 'BB1' },
        { route: 'CDG → JFK', flights: 'DL 219', cabin: 'MAIN' },
      ],
    });
    // Modify → Find Flights on this trip gave Delta One out and Main back on 27 Dec 2026.
    const url = decodeURIComponent(mixed.deltaWholeTrip!.url);
    expect(url).toContain('cabin=BB1&paxCount=1&price=0.00&tripType=multiCity');
    expect(url).toContain('itinSegment[0]=0:Z:JFK:FCO:DL:182:APR:05:2027:04P');
    expect(url).toContain('itinSegment[1]=1:V:CDG:JFK:DL:219:APR:19:2027:09A');
    // Same cabin throughout: one direct link, nothing to pick.
    const same = delta(`${out}2 DL 219 Z 19APR CDG JFK 930A 1148A CABIN-BUSINESS`);
    expect(same.deltaLinks).toHaveLength(1);
    expect(same.deltaWholeTrip).toBeUndefined();
  });

  it('warns when a connection mixes cabins, but not for First into Delta One', () => {
    const feeder = (cls: string, name: string) =>
      delta(`1 DL 2097 ${cls} 17MAR RDU DTW 615P 807P CABIN-${name}\n2 DL 136 Z 17MAR DTW AMS 945P 1035A CABIN-BUSINESS`);
    expect(codes(feeder('Y', 'ECONOMY'))).toContain('delta-mixed-connection');
    expect(codes(feeder('F', 'FIRST'))).not.toContain('delta-mixed-connection');
    expect(feeder('F', 'FIRST').deltaLinks[0].cabin).toBe('BB1');
  });
});

describe('Delta rules', () => {
  it('writes the departure hour the way Delta does', () => {
    expect(['00:15', '09:59', '12:59', '23:20'].map(deltaHour)).toEqual(['12A', '09A', '12P', '11P']);
  });

  it('keeps a long international connection in one journey', () => {
    const analysis = delta(
      '1 DL 5009 Y 16MAR RDU JFK 210P 400P CABIN-ECONOMY\n2 DL 3 Y 16MAR JFK LHR 1120P 1030A CABIN-ECONOMY',
    );
    expect(analysis.plan.slices).toHaveLength(1);
  });

  it('blocks what delta.com cannot sell, and dates that do not exist', () => {
    expect(delta('1 AA 100 J 16MAR JFK LHR 700P 700A').canBuild).toBe(false);
    expect(delta('1 DL 3 Z 30FEB JFK LHR 1120P 1030A').canBuild).toBe(false);
    expect(delta('1 DL 3 Z 16MAR JFK LHR 1120P 1030A', { pax: { adults: 10 } }).canBuild).toBe(false);
  });

  it('counts travellers without lap infants and says ages are not carried', () => {
    const analysis = delta('1 DL 3 Z 16MAR JFK LHR 1120P 1030A', { pax: { adults: 2, children: 1, lap: 1 } });
    expect(analysis.deltaLinks[0].url).toContain('paxCount=3');
    expect(codes(analysis)).toContain('delta-pax-types');
  });

  it('does not show American advice on a Delta link', () => {
    const analysis = delta('1 DL 3 Z 16MAR JFK LHR 1120P 1030A');
    expect(analysis.issues.map((i) => `${i.message} ${i.detail ?? ''}`).join(' ')).not.toMatch(/\bAA\b|aa\.com/);
  });

  it('picks the airline from the flights', () => {
    const pick = (text: string) => detectAirline(parseItinerary(text, { now }).segments);
    expect(pick('1 DL 3 Z 16MAR JFK LHR 1120P 1030A')).toBe('DL');
    expect(pick('1 AA 100 J 16MAR JFK LHR 700P 700A')).toBe('AA');
    expect(pick('1 AF 1 J 16MAR JFK CDG 530P 545A')).toBe('DL');
    expect(pick('1 BA 178 J 16MAR JFK LHR 700P 700A')).toBe('AA');
    expect(detectAirline([])).toBe('AA');
  });
});
