import { ExternalLink, Save, Trash2, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import type { Analysis } from '../lib/analyze';
import { summarizeAlternative, type LinkAlternativeDraft, type SavedLinkAlternative } from '../lib/alternatives';
import { cn } from '../lib/cn';
import { DELTA_CABINS, deltaCabinLabel, type Airline, type DeltaCabin } from '../lib/deltaLink';
import type { SliceItem } from '../lib/slices';
import type { BuildOptions, PassengerCounts } from '../lib/types';
import { Button, Card, CardHead, CopyButton, IconButton } from './ui';

interface Props {
  analysis: Analysis;
  options: BuildOptions;
  onOptionsChange: (patch: Partial<BuildOptions>) => void;
  onAirlineChange: (airline: Airline) => void;
  onDeltaCabin: (slices: number[], cabin: DeltaCabin) => void;
  savedAlternatives: SavedLinkAlternative[];
  onSaveAlternative: (draft: LinkAlternativeDraft) => void;
  onRemoveAlternative: (id: string) => void;
}

const AIRLINES: { code: Airline; label: string }[] = [
  { code: 'AA', label: 'American' },
  { code: 'DL', label: 'Delta' },
];

const OTHER_PAX: { key: keyof PassengerCounts; label: string; hint: string }[] = [
  { key: 'seniors', label: 'Seniors', hint: '65 and over' },
  { key: 'children', label: 'Children', hint: '2–11' },
  { key: 'youth', label: 'Youth', hint: '12–17' },
  { key: 'infants', label: 'Infants', hint: 'In a seat — one per adult' },
  { key: 'lap', label: 'Lap infants', hint: 'Under 2 on a lap' },
];

interface ReadyLink {
  url: string;
  route: string;
  items: SliceItem[];
  delta?: { slices: number[]; cabin: DeltaCabin };
}

function Counter({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number;
  onChange: (next: number) => void;
}) {
  return (
    <div
      title={hint}
      className="flex items-center justify-between gap-1 rounded-md border border-line bg-panel-2 px-1.5 py-1"
    >
      <span className="truncate text-[10px] text-muted">{label}</span>
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          aria-label={`Fewer ${label.toLowerCase()}`}
          onClick={() => onChange(Math.max(0, value - 1))}
          disabled={value === 0}
          className="grid h-4 w-4 place-items-center rounded border border-line-2 text-[10px] text-muted transition-colors hover:bg-panel-3 hover:text-ink disabled:pointer-events-none disabled:opacity-30"
        >
          −
        </button>
        <span
          className={cn(
            'w-3.5 text-center font-mono text-[11px]',
            value > 0 ? 'text-ink' : 'text-faint/60',
          )}
        >
          {value}
        </span>
        <button
          type="button"
          aria-label={`More ${label.toLowerCase()}`}
          onClick={() => onChange(Math.min(9, value + 1))}
          className="grid h-4 w-4 place-items-center rounded border border-line-2 text-[10px] text-muted transition-colors hover:bg-panel-3 hover:text-ink"
        >
          +
        </button>
      </div>
    </div>
  );
}

function OpenRow({ url, site }: { url: string; site: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <Button
        variant="primary"
        className="flex-1"
        onClick={() => window.open(url, '_blank', 'noopener,noreferrer')}
      >
        <ExternalLink className="h-3.5 w-3.5" /> Open on {site}
      </Button>
      <CopyButton value={url} className="shrink-0" />
    </div>
  );
}

export function LinkPanel({
  analysis,
  options,
  onOptionsChange,
  onAirlineChange,
  onDeltaCabin,
  savedAlternatives,
  onSaveAlternative,
  onRemoveAlternative,
}: Props) {
  const [alternativeName, setAlternativeName] = useState('');
  const { airline, canBuild, counts, plan } = analysis;
  const pax = options.passengers;
  const site = airline === 'DL' ? 'delta.com' : 'aa.com';
  const others = OTHER_PAX.reduce((sum, field) => sum + pax[field.key], 0);

  const setPax = (key: keyof PassengerCounts, value: number) =>
    onOptionsChange({ passengers: { ...pax, [key]: value } });

  let links: ReadyLink[] = [];
  if (canBuild) {
    links =
      airline === 'DL'
        ? analysis.deltaLinks.map(({ url, route, items, slices, cabin }) => ({
            url,
            route,
            items,
            delta: { slices, cabin },
          }))
        : [{ url: analysis.link.url, route: '', items: plan.items }];
  }

  const whole = canBuild ? analysis.deltaWholeTrip : undefined;

  const save = () => {
    if (!links.length) return;
    const name = alternativeName.trim() || `Option ${savedAlternatives.length + 1}`;
    links.forEach((link) =>
      onSaveAlternative({
        label: links.length > 1 ? `${name} (${link.route})` : name,
        summary: summarizeAlternative(link.items),
        url: link.url,
      }),
    );
    if (whole) {
      const cabins = whole.directions.map((d) => `${d.route} ${deltaCabinLabel(d.cabin)}`).join(', ');
      onSaveAlternative({
        label: `${name} (one ticket, pick ${cabins})`,
        summary: summarizeAlternative(whole.items),
        url: whole.url,
      });
    }
    setAlternativeName('');
  };

  return (
    <Card>
      <CardHead
        step="03"
        title="Get the link"
        right={
          <div role="group" aria-label="Airline" className="flex rounded-lg border border-line bg-panel-2 p-0.5">
            {AIRLINES.map(({ code, label }) => (
              <button
                key={code}
                type="button"
                aria-pressed={airline === code}
                onClick={() => onAirlineChange(code)}
                className={cn(
                  'rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors',
                  airline === code ? 'bg-gold-400 text-[#1a1200]' : 'text-muted hover:text-ink',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        }
      />

      <div className="space-y-3 p-3">
        <div className="rounded-lg border border-line bg-panel-2/50 p-2">
          <Counter
            label="Adults"
            hint="12 and over"
            value={pax.adults}
            onChange={(value) => setPax('adults', value)}
          />
          <details className="mt-1.5" open={others > 0 || undefined}>
            <summary className="cursor-pointer select-none text-[10.5px] text-faint hover:text-muted">
              Children, seniors and infants
            </summary>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              {OTHER_PAX.map((field) => (
                <Counter
                  key={field.key}
                  label={field.label}
                  hint={field.hint}
                  value={pax[field.key]}
                  onChange={(value) => setPax(field.key, value)}
                />
              ))}
            </div>
          </details>
        </div>

        {!plan.items.length ? (
          <p className="px-1 py-2 text-[11.5px] text-faint">Paste your flights and the link appears here.</p>
        ) : !canBuild ? (
          <div className="flex items-start gap-2.5 rounded-lg border border-red-500/25 bg-red-500/[0.07] px-2.5 py-2">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <p className="text-[12px] text-red-200">
              Fix {counts.error === 1 ? 'the red item' : `${counts.error} red items`} under the flights to get the link.
            </p>
          </div>
        ) : (
          <>
          <div className={cn('space-y-3', whole && 'rounded-lg border border-gold-400/30 bg-gold-400/[0.05] p-2.5')}>
          {whole && (
            <div className="space-y-1">
              <p className="text-[11.5px] font-medium text-ink">Links to send: one ticket per direction</p>
              <p className="text-[11px] leading-relaxed text-muted">
                Each opens in the right cabin. Send {links.length === 2 ? 'both' : `all ${links.length}`}, using Copy link here and not the address on
                Delta’s page.
              </p>
            </div>
          )}
          {links.map((link) => (
            <div key={link.url} className="space-y-2">
              {links.length > 1 && <p className="px-0.5 text-[11.5px] font-medium text-ink">{link.route}</p>}
              {link.delta && (
                <label className="flex items-center justify-between gap-2 px-0.5 text-[11.5px] text-muted">
                  Opens in
                  <select
                    aria-label={`Delta cabin ${link.route}`}
                    value={link.delta.cabin}
                    onChange={(event) => onDeltaCabin(link.delta!.slices, event.target.value as DeltaCabin)}
                    className="h-7 rounded-md border border-line bg-panel-3 px-1.5 text-[11.5px] text-ink [color-scheme:dark]"
                  >
                    {DELTA_CABINS.map(({ code, label }) => (
                      <option key={code} value={code}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <OpenRow url={link.url} site={site} />
            </div>
          ))}
          </div>
          {whole && (
            <div className="space-y-2 rounded-lg border border-line bg-panel-2/50 p-2.5">
              <p className="text-[11.5px] font-medium text-ink">One ticket: often cheaper, no link to send</p>
              <p className="text-[11px] leading-relaxed text-muted">
                Delta has no lasting link for different cabins, so pick them yourself and book right away.
              </p>
              <Button
                className="w-full"
                onClick={() => window.open(whole.url, '_blank', 'noopener,noreferrer')}
              >
                <ExternalLink className="h-3.5 w-3.5" /> {whole.opens === 'list' ? 'Open the flight list' : 'Open the trip'} on {site}
              </Button>
              {whole.opens === 'trip' && (
                <p className="text-[11px] leading-relaxed text-muted">
                  Delta opens every flight in {deltaCabinLabel(whole.cabin)} first. To get your cabins:
                </p>
              )}
              <ol className="list-decimal space-y-1 pl-4 text-[11px] leading-relaxed text-muted">
                {whole.opens === 'trip' && (
                  <li>
                    Press Continue on the “Fare Change” notice. At the top, press{' '}
                    <span className="text-ink">Modify</span>, then <span className="text-ink">Find Flights</span>.
                    The cities and dates are already filled in.
                  </li>
                )}
                {whole.directions.map((direction, index) => (
                  <li key={`${direction.route} ${direction.flights}`}>
                    <span className="text-ink">{direction.route}</span>: find{' '}
                    <span className="text-ink">{direction.flights}</span> and click its{' '}
                    <span className="text-ink">{deltaCabinLabel(direction.cabin)}</span> price.
                    {index === 0 && ' Then press Select under Classic, not Basic. On Air France flights, pick the one without “Refundable”.'}
                  </li>
                ))}
                <li>
                  Check the cabins and price, then book. <span className="text-ink">Don’t send that page’s address</span>:
                  it stops working within about 20 minutes. A screenshot is fine.
                </li>
              </ol>
            </div>
          )}
          </>
        )}

        {canBuild && (
          <p className="px-0.5 text-[10.5px] leading-relaxed text-faint">
            {airline === 'DL'
              ? 'Delta picks the fare, so the booking class can differ. Press Continue on its “Fare Change” notice. If Delta shows an error, try another cabin.'
              : 'AA checks the price again when the link opens.'}
          </p>
        )}

        <details className="rounded-lg border border-line bg-panel-2/50 p-2.5">
          <summary className="cursor-pointer select-none text-[11px] text-muted hover:text-ink">
            Saved links ({savedAlternatives.length})
          </summary>
          <div className="mt-2 flex gap-1.5">
            <input
              aria-label="Name for the saved link"
              value={alternativeName}
              onChange={(event) => setAlternativeName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') save();
              }}
              placeholder={`Option ${savedAlternatives.length + 1}`}
              className="h-7 min-w-0 flex-1 rounded-md border border-line bg-panel-3 px-2 text-[10.5px] text-ink placeholder:text-faint focus:border-gold-400/50 focus:outline-none"
            />
            <Button size="sm" onClick={save} disabled={!links.length}>
              <Save className="h-3 w-3" /> Save link
            </Button>
          </div>
          {savedAlternatives.length > 0 && (
            <div className="mt-2 space-y-1.5">
              {savedAlternatives.map((alternative) => (
                <div
                  key={alternative.id}
                  className="flex items-center gap-2 rounded-md border border-line/80 bg-black/20 px-2 py-1.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[10.5px] font-medium text-ink" title={alternative.label}>
                      {alternative.label}
                    </p>
                    <p className="truncate font-mono text-[9px] text-faint" title={alternative.summary}>
                      {alternative.summary}
                    </p>
                  </div>
                  <a
                    href={alternative.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-6 shrink-0 items-center gap-1 rounded border border-line-2 px-1.5 text-[9.5px] text-muted hover:bg-panel-3 hover:text-ink"
                  >
                    <ExternalLink className="h-2.5 w-2.5" /> Open
                  </a>
                  <CopyButton
                    value={alternative.url}
                    label="Copy"
                    variant="ghost"
                    className="h-6 shrink-0 px-1.5 text-[9.5px]"
                  />
                  <IconButton
                    label={`Remove ${alternative.label}`}
                    onClick={() => onRemoveAlternative(alternative.id)}
                    className="h-6 w-6 shrink-0"
                  >
                    <Trash2 className="h-3 w-3" />
                  </IconButton>
                </div>
              ))}
            </div>
          )}
        </details>

        {airline === 'AA' && (
          <details className="px-0.5 text-[10.5px] text-faint">
            <summary className="cursor-pointer select-none hover:text-muted">More options</summary>
            <label className="mt-2 flex items-center justify-between gap-2">
              Country the fare is sold in
                <select
                  value={options.posCountry}
                  onChange={(event) => onOptionsChange({ posCountry: event.target.value })}
                  className="h-7 rounded-md border border-line bg-panel-3 px-1.5 text-[11px] text-ink [color-scheme:dark]"
                >
                  {['US', 'GB', 'CA', 'EG', 'AE', 'SA', 'FR', 'DE', 'ES', 'IT', 'QA', 'JO'].map(
                    (country) => (
                      <option key={country} value={country}>
                        {country}
                      </option>
                    ),
                  )}
                </select>
            </label>
          </details>
        )}
      </div>
    </Card>
  );
}
