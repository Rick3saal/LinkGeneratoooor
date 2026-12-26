import { BOOKING_WINDOW_DAYS } from './checks';
import { addDaysIso, daysBetweenIso, inferYear, isoDate, parseIsoDate } from './time';

export interface Sample {
  label: string;
  note: string;
  text: string;
}

export const EXAMPLES: Sample[] = [
  {
    label: 'JFK–LHR',
    note: 'Round trip, one leg each way',
    text: `1 AA 142 10NOV JFK LHR 1010A 1010P 777 7.00 0 N  CABIN-BUSINESS
2 AA 6930 16DEC LHR JFK 820A 1120A 777 8.00 0 N  CABIN-BUSINESS
*LHR-JFK OPERATED BY BRITISH AIRWAYS

<--additional-->
1 AA 142I 10NOV
2 AA 6930I 16DEC`,
  },
  {
    label: 'JFK–BCN via MAD',
    note: 'Next-day connection on the way out',
    text: `1 AA 94 11NOV JFK MAD 745P 850A¥1 777 7.05 0 N  CABIN-BUSINESS
2 AA 8727 12NOV MAD BCN 1025A 1145A 320 1.20 0 N  CABIN-BUSINESS
3 AA 67 16DEC BCN JFK 1225P 405P 32N 9.40 0 N  CABIN-BUSINESS

<--additional-->
1 AA 94I 11NOV
2 AA 8727I 12NOV
3 AA 67I 16DEC`,
  },
  {
    label: 'EWR–FRA · 4 legs',
    note: 'Two slices, four codeshares',
    text: `1 AA 6943 10NOV EWR LHR 630P 630A¥1 777 7.00 0 N  CABIN-BUSINESS
*EWR-LHR OPERATED BY BRITISH AIRWAYS
2 AA 7123 11NOV LHR FRA 745A 1025A 320 1.40 0 N  CABIN-BUSINESS
*LHR-FRA OPERATED BY BRITISH AIRWAYS
3 AA 6842 16DEC FRA LHR 720A 820A 319 2.00 0 N  CABIN-BUSINESS
*FRA-LHR OPERATED BY BRITISH AIRWAYS
4 AA 6936 16DEC LHR JFK 935A 1235P 777 8.00 0 N  CABIN-BUSINESS
*LHR-JFK OPERATED BY BRITISH AIRWAYS

<--additional-->
1 AA 6943R 10NOV
2 AA 7123J 11NOV
3 AA 6842I 16DEC
4 AA 6936I 16DEC`,
  },
  {
    label: 'Codeshares',
    note: 'Partner metal, AA-number-less — see the codeshare checks',
    text: `1 EI 8812 19JAN JFK LHR 610P 615A¥1 351 7.05 0 N  CABIN-BUSINESS
*JFK-LHR OPERATED BY /BA CABIN-BUSINESS
2 BA 482 20JAN LHR BCN 1125A 240P 32Q 2.15 0 N  CABIN-ECONOMY
3 BA 475 26FEB BCN LHR 1140A 105P 32Q 2.25 0 N  CABIN-ECONOMY
4 EI 8815 26FEB LHR JFK 215P 520P 77W 8.05 0 N  CABIN-BUSINESS
*LHR-JFK OPERATED BY /BA CABIN-BUSINESS
5 AS 1470 27FEB LAX SJD 130P 503P 73J 2.33 0 N  CABIN-ECONOMY

&lt;--additional--&gt;
1 EI 8812I 19JAN
2 BA 482Y 20JAN
3 BA 475Y 26FEB
4 EI 8815I 26FEB
5 AS 1470O 27FEB`,
  },
];

export const EXAMPLE_LABELS = EXAMPLES.map((e) => e.label);

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DATE_TOKEN = new RegExp(`\\b(\\d{2})(${MONTHS.join('|')})\\b`, 'g');

/**
 * The examples as the app should show them today. Their recorded dates are kept
 * while every flight is on sale; otherwise the whole trip moves by full weeks
 * (same weekdays, same gaps) to start about two months from now.
 * `EXAMPLES` itself never changes: the golden-link tests depend on it.
 */
export function examplesFor(now: Date = new Date()): Sample[] {
  const today = isoDate(now.getUTCFullYear(), now.getUTCMonth() + 1, now.getUTCDate());
  return EXAMPLES.map((example) => {
    const tokens = [...example.text.matchAll(DATE_TOKEN)];
    if (!tokens.length) return example;
    const iso = (day: string, month: string, year: number) =>
      isoDate(year, MONTHS.indexOf(month) + 1, Number(day));
    const [, firstDay, firstMonth] = tokens[0];
    const year = inferYear(MONTHS.indexOf(firstMonth) + 1, Number(firstDay), now, 0);
    const first = iso(firstDay, firstMonth, year);
    // Examples run forwards, so an earlier-looking date belongs to the next year.
    const resolve = (day: string, month: string) => {
      const date = iso(day, month, year);
      return date < first ? iso(day, month, year + 1) : date;
    };
    const last = tokens.map((t) => resolve(t[1], t[2])).sort().at(-1) ?? first;
    if (daysBetweenIso(today, last) <= BOOKING_WINDOW_DAYS) return example;

    const shift = -Math.floor((daysBetweenIso(today, first) - 60) / 7) * 7;
    return {
      ...example,
      text: example.text.replace(DATE_TOKEN, (_, day: string, month: string) => {
        const moved = parseIsoDate(addDaysIso(resolve(day, month), shift));
        return moved ? `${String(moved.day).padStart(2, '0')}${MONTHS[moved.month - 1]}` : `${day}${month}`;
      }),
    };
  });
}

/** What the UI offers, fixed for the lifetime of the page. */
export const LIVE_EXAMPLES = examplesFor();
