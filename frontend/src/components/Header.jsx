import { Database, History, Sparkles } from 'lucide-react';

const HEALTH = {
  checking: { dot: 'bg-amber-400', ring: 'bg-amber-400/40', text: 'text-amber-200', label: 'Connecting\u2026' },
  online: { dot: 'bg-emerald-400', ring: 'bg-emerald-400/40', text: 'text-emerald-200', label: 'API online' },
  offline: { dot: 'bg-rose-400', ring: 'bg-rose-400/40', text: 'text-rose-200', label: 'API offline' },
};

export default function Header({ health, historyCount, onOpenHistory }) {
  const h = HEALTH[health.status] ?? HEALTH.checking;
  const online = health.status === 'online';

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-obsidian/70 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-cyan-400 to-indigo-500 shadow-lg shadow-cyan-500/25">
            <Sparkles className="h-[18px] w-[18px] text-slate-950" strokeWidth={2.5} />
          </div>
          <div className="leading-tight">
            <div className="text-[15px] font-semibold tracking-tight text-white">QueryForge</div>
            <div className="hidden font-mono text-[11px] text-slate-400 sm:block">natural-language BI engine</div>
          </div>
        </div>

        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          <div
            className={`hidden items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 font-mono text-xs md:flex ${
              online ? 'text-slate-200' : 'text-slate-400'
            }`}
            title="Active database"
          >
            <Database className="h-3.5 w-3.5 text-cyan-300" />
            <span>PostgreSQL 16</span>
            <span className="text-slate-500">&middot;</span>
            <span>nl2sql</span>
            {health.tables != null && (
              <>
                <span className="text-slate-500">&middot;</span>
                <span>{health.tables} tables</span>
              </>
            )}
          </div>

          <div
            className={`flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium ${h.text}`}
            role="status"
            aria-live="polite"
          >
            <span className="relative flex h-2 w-2">
              {health.status !== 'offline' && (
                <span className={`absolute inline-flex h-full w-full animate-ping rounded-full ${h.ring}`} />
              )}
              <span className={`relative inline-flex h-2 w-2 rounded-full ${h.dot}`} />
            </span>
            <span>{h.label}</span>
            {online && health.latencyMs != null && (
              <span className="hidden font-mono text-slate-400 sm:inline">{health.latencyMs} ms</span>
            )}
          </div>

          <button type="button" className="btn relative" onClick={onOpenHistory} aria-label="Open query history">
            <History className="h-4 w-4" />
            <span className="hidden sm:inline">History</span>
            {historyCount > 0 && (
              <span className="grid h-5 min-w-[20px] place-items-center rounded-full bg-cyan-400/15 px-1.5 font-mono text-[11px] text-cyan-200">
                {historyCount}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}