import { useCallback, useState } from 'react';
import Header from './components/Header.jsx';
import QueryBar from './components/QueryBar.jsx';
import KpiStrip from './components/KpiStrip.jsx';
import VisualizationCard from './components/VisualizationCard.jsx';
import SqlDrawer from './components/SqlDrawer.jsx';
import HistoryPanel from './components/HistoryPanel.jsx';
import ErrorBanner from './components/ErrorBanner.jsx';
import ResultSkeleton from './components/Skeletons.jsx';
import EmptyState from './components/EmptyState.jsx';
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

  const execute = useCallback(
    async (q) => {
      const text = q.trim();
      if (!text) return;
      setQuestion(text);
      const data = await run(text);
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
    [run, addToHistory],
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
        <QueryBar
          value={question}
          onChange={setQuestion}
          onSubmit={execute}
          onPick={execute}
          loading={state.status === 'loading'}
        />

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