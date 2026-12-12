import { useMemo } from 'react';
import { BookmarkCheck, BookmarkPlus, ChevronDown, Database, Terminal, X } from 'lucide-react';
import QueryBar from '../components/QueryBar.jsx';
import KpiStrip from '../components/KpiStrip.jsx';
import VisualizationCard from '../components/VisualizationCard.jsx';
import SqlDrawer from '../components/SqlDrawer.jsx';
import ErrorBanner from '../components/ErrorBanner.jsx';
import ResultSkeleton from '../components/Skeletons.jsx';
import EmptyState from '../components/EmptyState.jsx';
import CsvUploadButton from '../components/CsvUploadButton.jsx';
import { applyDisplaySettings } from '../lib/display.js';
import { BTN, PageHeader } from '../shell/ui.jsx';

export default function QueryPage({
  state,
  loading,
  question,
  onQuestionChange,
  onRun,
  onDismiss,
  datasets,
  activeDataset,
  onSelectDataset,
  onUploaded,
  lastRun,
  isSaved,
  onSave,
  settings,
}) {
  const vizData = useMemo(
    () => (state.status === 'success' ? applyDisplaySettings(state.data, settings) : null),
    [state, settings],
  );
  const alreadySaved = lastRun ? isSaved(lastRun.question, lastRun.dataset) : false;

  return (
    <div>
      <PageHeader
        icon={Terminal}
        title="Query Analyzer"
        subtitle="Ask questions in plain English to generate verified SQL and interactive charts."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative inline-flex items-center">
              <Database className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-emerald-400" />
              <select
                value={activeDataset ? activeDataset.tableName : ''}
                onChange={(e) => onSelectDataset(e.target.value || null)}
                disabled={loading}
                aria-label="Active dataset"
                className="max-w-[240px] appearance-none truncate rounded-xl border border-slate-700/80 bg-slate-900/85 py-2 pl-9 pr-9 font-mono text-xs text-slate-200 backdrop-blur-sm transition-all duration-150 hover:border-emerald-500/50 hover:bg-slate-800/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <option value="">Default &middot; PostgreSQL (nl2sql)</option>
                {datasets.map((d) => (
                  <option key={d.tableName} value={d.tableName}>
                    {d.tableName}
                    {d.rowCount != null ? ` (${d.rowCount} rows)` : ''}
                    {d.available ? '' : ' - expired'}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 h-3.5 w-3.5 text-slate-400" />
            </div>

            {activeDataset && (
              <span className="inline-flex max-w-full items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 font-mono text-[11px] text-emerald-300">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                <span className="truncate">
                  Active: {activeDataset.tableName}
                  {activeDataset.rowCount != null ? ` (${activeDataset.rowCount} rows)` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => onSelectDataset(null)}
                  aria-label="Switch back to the default dataset"
                  title="Switch back to the default dataset"
                  className="rounded-full p-0.5 text-emerald-200 transition hover:bg-emerald-500/20 hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}

            <CsvUploadButton onUploaded={onUploaded} disabled={loading} />
          </div>
        }
      />

      <QueryBar value={question} onChange={onQuestionChange} onSubmit={onRun} onPick={onRun} loading={loading} />

      {activeDataset && activeDataset.suggestedPrompts?.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="font-mono text-[11px] uppercase tracking-wide text-slate-500">Suggested for this dataset</span>
          {activeDataset.suggestedPrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={loading}
              onClick={() => onRun(prompt)}
              title={prompt}
              className="group inline-flex max-w-xs items-center gap-2 rounded-full border border-slate-700/80 bg-slate-900/80 px-3 py-1 text-xs text-slate-300 transition-all duration-150 hover:border-emerald-500/50 hover:bg-slate-800/90 hover:text-white hover:shadow-[0_0_18px_-6px_rgba(16,185,129,0.6)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500/70 group-hover:bg-emerald-400" />
              <span className="truncate">{prompt}</span>
            </button>
          ))}
        </div>
      )}

      <div className="mt-8 space-y-6">
        {state.status === 'idle' && <EmptyState />}
        {state.status === 'loading' && <ResultSkeleton />}
        {state.status === 'error' && (
          <ErrorBanner error={state.error} onRetry={() => onRun(question)} onDismiss={onDismiss} />
        )}
        {state.status === 'success' && (
          <div key={state.data.queryId} className="space-y-6">
            {lastRun && (
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  className={BTN}
                  disabled={alreadySaved}
                  onClick={() => onSave(lastRun.question, lastRun.dataset)}
                >
                  {alreadySaved ? <BookmarkCheck className="h-3.5 w-3.5 text-emerald-400" /> : <BookmarkPlus className="h-3.5 w-3.5" />}
                  {alreadySaved ? 'Saved' : 'Save query'}
                </button>
              </div>
            )}
            {settings.showKpis && <KpiStrip data={state.data} />}
            <VisualizationCard data={vizData} />
            {settings.showSql && <SqlDrawer data={state.data} />}
          </div>
        )}
      </div>
    </div>
  );
}