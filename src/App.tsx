import { useEffect, useMemo, useRef, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { ChecksPanel } from './components/ChecksPanel';
import { Header } from './components/Header';
import { ItineraryPanel } from './components/ItineraryPanel';
import { LinkPanel } from './components/LinkPanel';
import { PastePanel } from './components/PastePanel';
import { Button, Card, CopyButton } from './components/ui';
import { loadAirportTable, lookupAirport } from './lib/airports';
import { analyze } from './lib/analyze';
import { detectAirline, type Airline, type DeltaCabinChoice } from './lib/deltaLink';
import { oneSlicePerSegment } from './lib/slices';
import { cabinForClass } from './lib/classes';
import { makeSegment, parseItinerary, type ParseStats } from './lib/parse';
import {
  loadAlternatives,
  storeAlternatives,
  type LinkAlternativeDraft,
  type SavedLinkAlternative,
} from './lib/alternatives';
import { DEFAULT_BUILD_OPTIONS, type BuildOptions, type Issue, type Segment } from './lib/types';

/** A stop longer than this starts a new trip (the return, a stopover) instead of a connection. */
const SLICE_THRESHOLD_HOURS = 4;

export default function App() {
  const [text, setText] = useState('');
  const [segments, setSegments] = useState<Segment[]>([]);
  const [parseIssues, setParseIssues] = useState<Issue[]>([]);
  const [stats, setStats] = useState<ParseStats | null>(null);
  /** null = follow the flights that were pasted */
  const [airlineChoice, setAirlineChoice] = useState<Airline | null>(null);
  const [deltaCabins, setDeltaCabins] = useState<DeltaCabinChoice>({});
  const [options, setOptions] = useState<BuildOptions>(DEFAULT_BUILD_OPTIONS);
  const [savedAlternatives, setSavedAlternatives] = useState<SavedLinkAlternative[]>(loadAlternatives);
  const [yearOverride, setYearOverride] = useState<number | null>(null);
  const [dbReady, setDbReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);

  const parsedKey = useRef('|null');
  const editedSinceParse = useRef(false);
  const [resetNotice, setResetNotice] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadAirportTable()
      .then(() => !cancelled && setDbReady(true))
      .catch((error: unknown) => !cancelled && setDbError(String(error)));
    return () => {
      cancelled = true;
    };
  }, []);

  // Re-parse the paste (debounced) whenever the text or the year pin changes.
  useEffect(() => {
    const key = `${text}|${yearOverride}`;
    if (key === parsedKey.current) return;
    const handle = window.setTimeout(() => {
      if (editedSinceParse.current && yearOverride === null) setResetNotice(true);
      editedSinceParse.current = false;
      const result = parseItinerary(text, { yearOverride });
      setSegments(result.segments);
      setParseIssues(result.issues);
      setStats(result.stats);
      setAirlineChoice(null);
      setDeltaCabins({});
      parsedKey.current = key;
    }, 320);
    return () => window.clearTimeout(handle);
  }, [text, yearOverride]);

  const airline = airlineChoice ?? detectAirline(segments);

  const analysis = useMemo(() => {
    if (!dbReady) return null;
    return analyze(segments, options, {
      lookup: lookupAirport,
      thresholdHours: SLICE_THRESHOLD_HOURS,
      airline,
      deltaCabins,
      parseIssues,
      now: new Date(),
    });
  }, [segments, options, airline, deltaCabins, parseIssues, dbReady]);

  const hasManualSlices = segments.some(
    (s) => s.newSliceOverride === true || s.newSliceOverride === false,
  );

  const markEdited = () => {
    editedSinceParse.current = true;
  };

  const patchSegment = (id: string, patch: Partial<Segment>) => {
    markEdited();
    setSegments((prev) =>
      prev.map((segment) => {
        if (segment.id !== id) return segment;
        const next: Segment = { ...segment, ...patch };
        if (patch.bookingClass !== undefined) {
          next.classConflict = undefined;
          if (patch.cabin === undefined) {
            const derived = cabinForClass(patch.bookingClass, next.carrier);
            if (derived) next.cabin = derived;
          }
        }
        return next;
      }),
    );
  };

  const removeSegment = (id: string) => {
    markEdited();
    setSegments((prev) => prev.filter((segment) => segment.id !== id));
  };

  const moveSegment = (id: string, dir: -1 | 1) => {
    markEdited();
    setSegments((prev) => {
      const index = prev.findIndex((segment) => segment.id === id);
      const target = index + dir;
      if (index < 0 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const addSegment = () => {
    markEdited();
    setSegments((prev) => {
      const last = prev[prev.length - 1];
      return [
        ...prev,
        makeSegment({
          carrier: last?.carrier ?? airline,
          origin: last?.destination ?? '',
          destination: '',
          depDate: last?.depDate ?? new Date().toISOString().slice(0, 10),
          cabin: last?.cabin ?? 'ECONOMY',
        }),
      ];
    });
  };

  const resetSlices = () => {
    setSegments((prev) => prev.map((segment) => ({ ...segment, newSliceOverride: null })));
  };

  const splitEveryFlight = () => {
    markEdited();
    setSegments((prev) => oneSlicePerSegment(prev));
  };

  const saveAlternative = (draft: LinkAlternativeDraft) => {
    setSavedAlternatives((prev) => [
      {
        ...draft,
        id: `alternative-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      },
      ...prev,
    ]);
  };

  useEffect(() => storeAlternatives(savedAlternatives), [savedAlternatives]);

  const removeAlternative = (id: string) => {
    setSavedAlternatives((prev) => prev.filter((alternative) => alternative.id !== id));
  };

  const patchOptions = (patch: Partial<BuildOptions>) =>
    setOptions((prev) => ({ ...prev, ...patch }));

  const hasFlights = segments.length > 0;
  const firstUrl =
    analysis?.airline === 'DL' ? analysis.deltaLinks[0]?.url : analysis?.link.url;

  return (
    <div className="relative z-10 min-h-screen">
      <div className="mx-auto w-full max-w-[1440px] px-3 pb-28 sm:px-5 lg:px-8 xl:pb-14">
        <Header />

        {dbError && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-500/25 bg-red-500/[0.07] px-3 py-2">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <div>
              <p className="text-[12px] font-medium text-red-200">Airport database failed to load</p>
              <p className="text-[10.5px] text-red-200/60">{dbError}</p>
            </div>
          </div>
        )}

        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_416px] 2xl:grid-cols-[minmax(0,1fr)_460px]">
          <div className="space-y-4">
            <PastePanel
              text={text}
              onTextChange={setText}
              stats={stats}
              yearOverride={yearOverride}
              onYearOverride={setYearOverride}
              canSplit={!!analysis && analysis.plan.slices.length < analysis.plan.items.length}
              onSplitEveryFlight={splitEveryFlight}
              resetNotice={resetNotice}
              onDismissResetNotice={() => setResetNotice(false)}
            />

            {!hasFlights && text.trim() === '' ? null : analysis ? (
              <ItineraryPanel
                plan={analysis.plan}
                airline={analysis.airline}
                hasManualSlices={hasManualSlices}
                onPatch={patchSegment}
                onRemove={removeSegment}
                onMove={moveSegment}
                onAdd={addSegment}
                onResetSlices={resetSlices}
              />
            ) : (
              <LoadingCard lines={3} />
            )}

            {analysis && text.trim() !== '' && (
              <ChecksPanel issues={analysis.issues} segments={segments} />
            )}
          </div>

          <aside className="space-y-4">
            {analysis ? (
                <LinkPanel
                  analysis={analysis}
                  options={options}
                  onAirlineChange={(next) => {
                    setAirlineChoice(next);
                    setDeltaCabins({});
                  }}
                  onDeltaCabin={(slices, cabin) =>
                    setDeltaCabins((prev) => ({
                      ...prev,
                      ...Object.fromEntries(slices.map((slice) => [slice, cabin])),
                    }))
                  }
                  onOptionsChange={patchOptions}
                  savedAlternatives={savedAlternatives}
                  onSaveAlternative={saveAlternative}
                  onRemoveAlternative={removeAlternative}
                />
            ) : (
              <LoadingCard lines={5} />
            )}
          </aside>
        </div>

        <footer className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line/70 pt-4 text-[10.5px] text-faint">
          <span className="font-medium text-muted">El 3asool Scoop</span>
          <span className="ml-auto flex items-center gap-2">
            <span dir="rtl" className="text-faint/70">
              العسول سكوب
            </span>
            <span className="text-faint/40">|</span>
            <span>Not affiliated with American Airlines or Delta. Everything runs in your browser.</span>
          </span>
        </footer>
      </div>

      {analysis?.canBuild && firstUrl && analysis.deltaLinks.length < 2 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-panel/95 px-3 py-2 backdrop-blur xl:hidden">
          <div className="mx-auto flex max-w-3xl items-center gap-2">
            <Button
              variant="primary"
              className="flex-1"
              onClick={() => window.open(firstUrl, '_blank', 'noopener,noreferrer')}
            >
              Open on {analysis.airline === 'DL' ? 'delta.com' : 'aa.com'}
            </Button>
            <CopyButton value={firstUrl} />
          </div>
        </div>
      )}
    </div>
  );
}

function LoadingCard({ lines = 3 }: { lines?: number }) {
  return (
    <Card className="p-4">
      <div className="mb-3 h-3 w-32 rounded bg-panel-3" />
      <div className="space-y-2">
        {Array.from({ length: lines }).map((_, index) => (
          <div key={index} className="h-8 rounded-lg bg-panel-2">
            <div className="h-full w-full rounded-lg shimmer" />
          </div>
        ))}
      </div>
    </Card>
  );
}
