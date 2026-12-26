import { PlaneTakeoff } from 'lucide-react';

export function Header() {
  return (
    <header className="flex items-center gap-2.5 py-4">
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-gold-300 via-gold-400 to-gold-600 shadow-[0_10px_24px_-10px_rgba(247,201,72,0.7)]">
        <PlaneTakeoff
          className="h-[18px] w-[18px] -rotate-[12deg] text-[#1a1200]"
          strokeWidth={2.4}
        />
      </div>
      <div className="min-w-0">
        <h1 className="text-[15px] font-semibold tracking-tight text-ink">El 3asool Scoop</h1>
        <p className="text-[11px] text-muted">
          Paste flights, get the American or Delta link.
        </p>
      </div>
    </header>
  );
}
