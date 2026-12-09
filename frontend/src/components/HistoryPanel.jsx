import { useEffect } from 'react';
import { History, RotateCcw, Trash2, X, Zap } from 'lucide-react';
import { timeAgo } from '../lib/format.js';

export default function HistoryPanel({ open, items, onClose, onRun, onRemove, onClear }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Query history">
      <div className="absolute inset-0 animate-fade-in bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <aside className="absolute right-0 top-0 flex h-full w-full max-w-md animate-slide-in flex-col border-l border-white/10 bg-[#0a0f1c] shadow-2xl">
        <div className="flex items-center gap-3 border-b border-white/[0.07] px-5 py-4">
          <History className="h-4 w-4 text-cyan-300" />
          <div>
            <div className="text-sm font-semibold text-white">Query history</div>
            <div className="text-xs text-slate-500">Saved in this browser &middot; last 15</div>
          </div>
          <button type="button" className="btn ml-auto !px-2 !py-2" onClick={onClose} aria-label="Close history">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {items.length === 0 ? (
            <div className="mt-16 text-center">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-white/[0.03]">
                <History className="h-5 w-5 text-slate-500" />
              </div>
              <div className="mt-4 text-sm font-medium text-slate-200">No queries yet</div>
              <p className="mt-1 text-sm text-slate-500">Questions you run will show up here for one-click replay.</p>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {items.map((q) => (
                <li key={q.id}>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => onRun(q.question)}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onRun(q.question))}
                    className="group cursor-pointer rounded-xl border border-white/[0.07] bg-white/[0.03] p-3.5 transition hover:border-cyan-400/40 hover:bg-cyan-400/[0.05] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60"
                  >
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1 text-sm font-medium leading-snug text-slate-100">{q.question}</div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemove(q.id);
                        }}
                        className="rounded-md p-1 text-slate-600 opacity-0 transition hover:bg-white/[0.06] hover:text-rose-300 focus:opacity-100 group-hover:opacity-100"
                        aria-label="Remove from history"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-slate-500">
                      <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-slate-300">{q.chartType}</span>
                      <span>{q.rows} rows</span>
                      <span>{q.ms?.toLocaleString('en-US')} ms</span>
                      {q.cacheHit && (
                        <span className="inline-flex items-center gap-1 text-emerald-300">
                          <Zap className="h-3 w-3" />
                          cached
                        </span>
                      )}
                      <span className="ml-auto flex items-center gap-1 text-slate-500 group-hover:text-cyan-300">
                        <RotateCcw className="h-3 w-3" />
                        {timeAgo(q.at)}
                      </span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-white/[0.07] p-4">
            <button type="button" className="btn w-full !text-rose-200 hover:!border-rose-400/40" onClick={onClear}>
              <Trash2 className="h-4 w-4" />
              Clear history
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}