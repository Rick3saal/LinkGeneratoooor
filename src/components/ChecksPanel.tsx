import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { cn } from '../lib/cn';
import type { Issue, IssueLevel, Segment } from '../lib/types';
import { Card } from './ui';

const ICONS = {
  error: CircleAlert,
  warning: TriangleAlert,
  info: Info,
} as const;

const COLORS: Record<IssueLevel, string> = {
  error: 'text-red-400',
  warning: 'text-amber-400',
  info: 'text-sky-400',
};

const RING: Record<IssueLevel, string> = {
  error: 'border-red-500/20 bg-red-500/[0.04]',
  warning: 'border-amber-500/20 bg-amber-500/[0.04]',
  info: 'border-line bg-panel-2/40',
};

export function ChecksPanel({
  issues,
  segments,
}: {
  issues: Issue[];
  segments: Segment[];
}) {
  const [showNotes, setShowNotes] = useState(false);
  const problems = issues.filter((issue) => issue.level !== 'info');
  const notes = issues.length - problems.length;
  const shown = showNotes ? issues : problems;
  if (!issues.length) return null;

  const indexOf = (id?: string) =>
    id ? segments.findIndex((s) => s.id === id) : -1;

  return (
    <Card>
      <div className="flex items-center gap-2 px-4 py-2.5">
        <CircleCheck className={cn('h-3.5 w-3.5', problems.length ? 'text-faint' : 'text-emerald-400')} />
        <p className="text-[12px] text-ink">
          {problems.length
            ? `${problems.length} thing${problems.length === 1 ? '' : 's'} to check`
            : 'No problems found'}
        </p>
        {notes > 0 && (
          <button
            type="button"
            aria-expanded={showNotes}
            onClick={() => setShowNotes((v) => !v)}
            className="ml-auto text-[10.5px] text-faint hover:text-ink"
          >
            {showNotes ? 'Hide' : 'Show'} {notes} note{notes === 1 ? '' : 's'}
          </button>
        )}
      </div>
      {shown.length > 0 && (
        <div className="space-y-1.5 px-3 pb-3">
          {shown.map((issue, i) => {
            const Icon = ICONS[issue.level];
            const segIndex = indexOf(issue.segmentId);
            return (
              <div
                key={`${issue.code}-${issue.segmentId ?? 'doc'}-${i}`}
                className={cn('flex items-start gap-2 rounded-lg border px-2.5 py-2', RING[issue.level])}
              >
                <Icon className={cn('mt-0.5 h-3.5 w-3.5 shrink-0', COLORS[issue.level])} />
                <div className="min-w-0 flex-1">
                  <p className="text-[11.5px] leading-snug text-ink/90">{issue.message}</p>
                  {issue.detail && (
                    <p className="mt-0.5 text-[10.5px] leading-snug text-faint">{issue.detail}</p>
                  )}
                </div>
                {segIndex >= 0 && (
                  <span className="mt-0.5 shrink-0 rounded border border-line-2 bg-panel-3 px-1.5 py-[1px] font-mono text-[9.5px] text-faint">
                    flight {segIndex + 1}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
