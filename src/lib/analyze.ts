import { buildAaLink, type BuiltLink } from './aaLink';
import { passengerChecks, segmentChecks } from './checks';
import {
  buildDeltaLinks,
  isDomesticUs,
  type Airline,
  type DeltaCabinChoice,
  type DeltaLink,
  type DeltaWholeTrip,
} from './deltaLink';
import { planSlices, type SlicePlan } from './slices';
import type { AirportLookup, BuildOptions, Issue, IssueLevel, Segment } from './types';

export interface AnalysisContext {
  lookup: AirportLookup;
  thresholdHours: number;
  /** Whose site the link opens. Defaults to American. */
  airline?: Airline;
  /** Delta cabins picked by hand, per slice. */
  deltaCabins?: DeltaCabinChoice;
  now?: Date;
  /** Issues produced by the text parser (document level). */
  parseIssues?: Issue[];
}

export interface Analysis {
  plan: SlicePlan;
  airline: Airline;
  link: BuiltLink;
  /** Delta hand-offs: one, or one per direction when the cabins differ. */
  deltaLinks: DeltaLink[];
  /** The same trip as one link, when the cabins differ. */
  deltaWholeTrip?: DeltaWholeTrip;
  issues: Issue[];
  counts: Record<IssueLevel, number>;
  canBuild: boolean;
}

const LEVEL_ORDER: Record<IssueLevel, number> = { error: 0, warning: 1, info: 2 };

/**
 * One pass over the itinerary: absolute times → slices → validation → link.
 * The UI only ever needs this object.
 */
export function analyze(
  segments: Segment[],
  options: BuildOptions,
  ctx: AnalysisContext,
): Analysis {
  const airline = ctx.airline ?? 'AA';
  const plan = planSlices(segments, {
    lookup: ctx.lookup,
    // Delta sells an international connection of up to a day as one journey.
    thresholdHours:
      airline === 'DL' && !isDomesticUs(segments, ctx.lookup)
        ? Math.max(24, ctx.thresholdHours)
        : ctx.thresholdHours,
  });
  const delta =
    airline === 'DL'
      ? buildDeltaLinks(plan.slices, options.passengers, ctx.lookup, ctx.deltaCabins)
      : null;
  const link = buildAaLink({ items: plan.items, slices: plan.slices, options });
  const checks = [
    ...segmentChecks(segments, ctx.now ?? new Date(), airline),
    ...(delta ? [] : passengerChecks(options.passengers)),
  ];

  const seen = new Set<string>();
  const issues: Issue[] = [];
  for (const issue of [
    ...(ctx.parseIssues ?? []),
    ...checks,
    ...plan.issues,
    ...(delta ? delta.issues : link.errors),
  ]) {
    // Segment-level issues are deduped by code (the parser, the checks and the
    // builder all report the same missing field in their own words). Document
    // level issues keep their text so several skipped lines all show up.
    const key = issue.segmentId
      ? `${issue.code}|${issue.segmentId}`
      : `${issue.code}|${issue.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    issues.push(issue);
  }
  issues.sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]);

  const counts: Record<IssueLevel, number> = { error: 0, warning: 0, info: 0 };
  for (const issue of issues) counts[issue.level] += 1;

  return {
    plan,
    airline,
    link,
    deltaLinks: delta?.links ?? [],
    deltaWholeTrip: delta?.wholeTrip,
    issues,
    counts,
    // An impossible plan (a flight leaving before the previous one lands) still
    // encodes to a valid URL, so plan errors have to block the hand-off too.
    canBuild:
      (delta ? delta.ok : link.ok) &&
      segments.length > 0 &&
      // Delta gets a plain date in its link, so it must exist.
      !(delta && issues.some((issue) => issue.code === 'impossible-date')) &&
      !plan.issues.some((issue) => issue.level === 'error'),
  };
}
