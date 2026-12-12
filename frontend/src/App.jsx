import { useCallback, useEffect, useState } from 'react';
import Header from './components/Header.jsx';
import QueryBar from './components/QueryBar.jsx';
import KpiStrip from './components/KpiStrip.jsx';
import VisualizationCard from './components/VisualizationCard.jsx';
import SqlDrawer from './components/SqlDrawer.jsx';
import HistoryPanel from './components/HistoryPanel.jsx';
import ErrorBanner from './components/ErrorBanner.jsx';
import ResultSkeleton from './components/Skeletons.jsx';
import EmptyState from './components/EmptyState.jsx';
import CsvUploadButton from './components/CsvUploadButton.jsx';
import { fetchSchema } from './api/datasetsApi.js';
import { useAnalytics } from './hooks/useAnalytics.js';
import { useHealth } from './hooks/useHealth.js';
import { useQueryHistory } from './hooks/useQueryHistory.js';

export default function App() {
  const health = useHealth();
  const { state, run, dismiss } = useAnalytics();
  const history = useQueryHistory();
  const { add: addToHistory } = history;

  const [question, setQuestion] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);

  // Uploaded CSV dataset: { tableName, rowCount, columns, suggestedPrompts } or null (= default dataset)
  const [activeDataset, setActiveDataset] = useState(null);
  const [tableCount, setTableCount] = useState(null);

  const refreshSchema = useCallback(async () => {
    try {
      const schema = await fetchSchema();
      setTableCount(Array.isArray(schema?.tables) ? schema.tables.length : null);
    } catch {
      // The table counter is cosmetic; ignore failures.
    }
  }, []);

  useEffect(() => {
    refreshSchema();
  }, [refreshSchema]);

  const handleUploaded = useCallback(
    (dataset) => {
      setActiveDataset(dataset);
      refreshSchema();
    },
    [refreshSchema],
  );

  const clearDataset = useCallback(() => {
    setActiveDataset(null);
    refreshSchema();
  }, [refreshSchema]);

  const loading = state.status === 'loading';

  const execute = useCallback(
    async (q) => {
      const text = q.trim();
      if (!text) return;
      setQuestion(text);
      // Scope the question to the uploaded dataset; the backend validates the table name.
      const scoped = activeDataset ? `[[dataset:${activeDataset.tableName}]] ${text}` : text;
      const data = await run(scoped);
      if (data) {
        addToHistory({
          question: text,
          chartType: data.chartType,
          rows: data.rows?.length ?? 0,
          ms: data.executionTimeMs,
          cacheHit: data.cacheHit,
        });
      }
    },
    [run, addToHistory, activeDataset],
  );

  const replay = useCallback(
    (q) => {
      setHistoryOpen(false);
      execute(q);
    },
    [execute],
  );

  return (
    <div className="min-h-screen">
      <Header health={health} historyCount={history.items.length} onOpenHistory={() => setHistoryOpen(true)} />

      <main className="mx-auto max-w-7xl px-4 pb-24 sm:px-6">
        <section aria-label="Dataset" className="mt-4 flex flex-wrap items-center justify-end gap-3">
          {tableCount !== null && (
            <span className="font-mono text-[11px] text-slate-500">{tableCount} tables</span>
          )}
          {activeDataset && (
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 font-mono text-[11px] text-emerald-300">
              Active: {activeDataset.tableName} ({activeDataset.rowCount} rows)
              <button
                type="button"
                onClick={clearDataset}
                aria-label="Switch back to the default dataset"
                title="Switch back to the default dataset"
                className="rounded-full px-1 text-emerald-200 hover:bg-emerald-500/20 hover:text-white"
              >
                &#x2715;
              </button>
            </span>
          )}
          <CsvUploadButton onUploaded={handleUploaded} disabled={loading} />
        </section>

        <QueryBar
          value={question}
          onChange={setQuestion}
          onSubmit={execute}
          onPick={execute}
          loading={loading}
        />

        {activeDataset && activeDataset.suggestedPrompts?.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] uppercase tracking-wide text-slate-500">
              Suggested for this dataset
            </span>
            {activeDataset.suggestedPrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={loading}
                onClick={() => execute(prompt)}
                className="rounded-full border border-slate-700 bg-slate-800/60 px-3 py-1 text-xs text-slate-200 transition hover:border-emerald-500/60 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>
        )}

        <div className="mt-10 space-y-6">
          {state.status === 'idle' && <EmptyState />}
          {state.status === 'loading' && <ResultSkeleton />}
          {state.status === 'error' && (
            <ErrorBanner error={state.error} onRetry={() => execute(question)} onDismiss={dismiss} />
          )}
          {state.status === 'success' && (
            <div key={state.data.queryId} className="space-y-6">
              <KpiStrip data={state.data} />
              <VisualizationCard data={state.data} />
              <SqlDrawer data={state.data} />
            </div>
          )}
        </div>

        <footer className="mt-16 text-center font-mono text-[11px] text-slate-600">
          AI-generated SQL runs on a read-only PostgreSQL role &middot; AST-validated &middot; capped at 500 rows
        </footer>
      </main>

      <HistoryPanel
        open={historyOpen}
        items={history.items}
        onClose={() => setHistoryOpen(false)}
        onRun={replay}
        onRemove={history.remove}
        onClear={history.clear}
      />
    </div>
  );
}
