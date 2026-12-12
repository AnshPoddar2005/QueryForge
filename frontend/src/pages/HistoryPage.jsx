import { useMemo, useState } from 'react';
import { BookmarkCheck, BookmarkPlus, History, RotateCcw, Search, Trash2, Zap } from 'lucide-react';
import { timeAgo } from '../lib/format.js';
import { BTN, Badge, ConfirmButton, EmptyPanel, INPUT, PageHeader, Segmented } from '../shell/ui.jsx';

const MODES = [
  { value: 'all', label: 'All' },
  { value: 'cached', label: 'Cached' },
  { value: 'fresh', label: 'Fresh' },
];

export default function HistoryPage({ history, datasets, isSaved, onRerun, onSave, loading }) {
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState('all');
  const [datasetFilter, setDatasetFilter] = useState('all');
  const items = history.items;

  const datasetNames = useMemo(() => {
    const set = new Set();
    items.forEach((i) => {
      if (i.dataset) set.add(i.dataset);
    });
    return [...set];
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => {
      if (q && !i.question.toLowerCase().includes(q)) return false;
      if (mode === 'cached' && !i.cacheHit) return false;
      if (mode === 'fresh' && i.cacheHit) return false;
      if (datasetFilter === 'default' && i.dataset) return false;
      if (datasetFilter !== 'all' && datasetFilter !== 'default' && i.dataset !== datasetFilter) return false;
      return true;
    });
  }, [items, search, mode, datasetFilter]);

  return (
    <div>
      <PageHeader
        icon={History}
        title="Query History"
        subtitle="Your most recent questions, stored in this browser. Re-run them or save the useful ones."
        actions={
          <ConfirmButton icon={Trash2} onConfirm={history.clear} disabled={items.length === 0}>
            Clear history
          </ConfirmButton>
        }
      />

      {items.length === 0 ? (
        <EmptyPanel icon={History} title="No queries yet">
          Questions you run in the Query Analyzer will be listed here.
        </EmptyPanel>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search history"
                aria-label="Search history"
                className={`${INPUT} !pl-9`}
              />
            </div>
            <Segmented value={mode} options={MODES} onChange={setMode} ariaLabel="Filter by cache status" />
            <select
              value={datasetFilter}
              onChange={(e) => setDatasetFilter(e.target.value)}
              aria-label="Filter by dataset"
              className="rounded-xl border border-slate-700/80 bg-slate-900/85 px-3 py-2 font-mono text-xs text-slate-200 transition-all duration-150 hover:border-emerald-500/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
            >
              <option value="all">All datasets</option>
              <option value="default">Default dataset</option>
              {datasetNames.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>

          {filtered.length === 0 ? (
            <EmptyPanel icon={Search} title="No matching queries">
              Try a different search or clear the filters.
            </EmptyPanel>
          ) : (
            <ul className="space-y-2.5">
              {filtered.map((q) => {
                const dataset = q.dataset ?? null;
                const known = !dataset || datasets.some((d) => d.tableName === dataset);
                const saved = isSaved(q.question, dataset);
                return (
                  <li key={q.id} className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-4">
                    <div className="flex flex-wrap items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium leading-snug text-slate-100">{q.question}</div>
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-slate-500">
                          <Badge>{q.chartType}</Badge>
                          <span>{q.rows} rows</span>
                          <span>{q.ms?.toLocaleString('en-US')} ms</span>
                          {q.cacheHit && (
                            <span className="inline-flex items-center gap-1 text-emerald-300">
                              <Zap className="h-3 w-3" />
                              cached
                            </span>
                          )}
                          <Badge tone={dataset ? 'emerald' : 'slate'}>{dataset ?? 'default dataset'}</Badge>
                          {!known && <Badge tone="amber">dataset expired</Badge>}
                          <span>{timeAgo(q.at)}</span>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className={BTN} disabled={saved} onClick={() => onSave(q.question, dataset)}>
                          {saved ? <BookmarkCheck className="h-3.5 w-3.5 text-emerald-400" /> : <BookmarkPlus className="h-3.5 w-3.5" />}
                          {saved ? 'Saved' : 'Save Query'}
                        </button>
                        <button
                          type="button"
                          className={BTN}
                          disabled={loading || !known}
                          title={known ? 'Run again in the Query Analyzer' : 'The CSV dataset for this query has expired'}
                          onClick={() => onRerun(q.question, dataset)}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Re-run in Analyzer
                        </button>
                        <button type="button" className={`${BTN} !px-2`} onClick={() => history.remove(q.id)} aria-label="Remove from history">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
