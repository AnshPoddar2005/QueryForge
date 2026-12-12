import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Sidebar, { MobileBar } from './Sidebar.jsx';
import { ROUTE_LABELS } from './nav.js';
import { useRouter } from './router.jsx';
import { fetchSchema } from '../api/datasetsApi.js';
import { normalizeTables } from '../lib/schema.js';
import { useAnalytics } from '../hooks/useAnalytics.js';
import { useHealth } from '../hooks/useHealth.js';
import { useQueryHistory } from '../hooks/useQueryHistory.js';
import { useDatasets } from '../hooks/useDatasets.js';
import { useSavedQueries } from '../hooks/useSavedQueries.js';
import { useSettings } from '../hooks/useSettings.js';
import { useValidationLog } from '../hooks/useValidationLog.js';
import { usePersistedState } from '../hooks/usePersistedState.js';
import DashboardPage from '../pages/DashboardPage.jsx';
import QueryPage from '../pages/QueryPage.jsx';
import DataSourcesPage from '../pages/DataSourcesPage.jsx';
import SchemaPage from '../pages/SchemaPage.jsx';
import HistoryPage from '../pages/HistoryPage.jsx';
import SavedPage from '../pages/SavedPage.jsx';
import SecurityPage from '../pages/SecurityPage.jsx';
import SettingsPage from '../pages/SettingsPage.jsx';

export default function AppShell() {
  const { path, navigate } = useRouter();
  const health = useHealth();
  const { state, run, dismiss, restore } = useAnalytics();
  const history = useQueryHistory();
  const { add: addToHistory } = history;
  const saved = useSavedQueries();
  const { settings, update: updateSettings, reset: resetSettings } = useSettings();
  const { items: validationLog, log: logValidation, clear: clearValidation } = useValidationLog();
  const {
    items: datasetItems,
    activeName,
    activeDataset,
    upsert,
    activate,
    remove: forgetDataset,
    clearAll: forgetAllDatasets,
  } = useDatasets();

  const [question, setQuestion] = useState('');
  const [lastRun, setLastRun] = useState(null);
  const [schema, setSchema] = useState({ status: 'loading', tables: [], error: null });
  const [collapsed, setCollapsed] = usePersistedState('queryforge.sidebar.collapsed', false, (v) => v === true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pendingRef = useRef({ question: '', dataset: null });

  // ------------------------------------------------------------ schema
  const refreshSchema = useCallback(async () => {
    setSchema((s) => ({ ...s, status: s.tables.length ? 'refreshing' : 'loading', error: null }));
    try {
      const data = await fetchSchema();
      setSchema({ status: 'ready', tables: normalizeTables(data), error: null });
    } catch (e) {
      setSchema((s) => ({ ...s, status: 'error', error: e?.message ?? 'Schema request failed.' }));
    }
  }, []);

  useEffect(() => {
    refreshSchema();
  }, [refreshSchema]);

  // Uploaded datasets known to this browser, flagged with whether the backend still lists them.
  const schemaNames = useMemo(
    () => (schema.status === 'ready' || schema.status === 'refreshing' ? new Set(schema.tables.map((t) => t.name)) : null),
    [schema],
  );
  const datasets = useMemo(
    () => datasetItems.map((d) => ({ ...d, available: schemaNames ? schemaNames.has(d.tableName) : true })),
    [datasetItems, schemaNames],
  );

  // ------------------------------------------------------------ page title + mobile drawer
  useEffect(() => {
    document.title = `${ROUTE_LABELS[path] ?? 'QueryForge'} - QueryForge`;
    setMobileOpen(false);
  }, [path]);

  // ------------------------------------------------------------ running queries
  /**
   * dataset === undefined -> use the currently active dataset
   * dataset === null      -> use the default PostgreSQL dataset
   * dataset === object    -> use (and remember) that uploaded dataset
   */
  const runPrompt = useCallback(
    async (q, dataset) => {
      const text = String(q ?? '').trim();
      if (!text) return;
      const target = dataset === undefined ? activeDataset : dataset;
      if (dataset !== undefined) {
        if (target) upsert(target);
        else activate(null);
      }
      const datasetName = target ? target.tableName : null;
      const startedAt = Date.now();
      setQuestion(text);
      pendingRef.current = { question: text, dataset: datasetName, startedAt };
      setLastRun({ question: text, dataset: datasetName });

      // Scope the question to the uploaded dataset; the backend validates the table name.
      const scoped = target ? `[[dataset:${target.tableName}]] ${text}` : text;
      const data = await run(scoped);
      if (data) {
        const snapshotRows = Array.isArray(data.rows) ? data.rows.slice(0, 50) : [];
        addToHistory({
          queryId: data.queryId || `q_${Date.now()}`,
          question: text,
          prompt: text,
          sql: data.sql ?? null,
          status: 'success',
          dataset: datasetName,
          chartType: data.chartType,
          rows: data.rows?.length ?? 0,
          ms: data.executionTimeMs ?? Date.now() - startedAt,
          cacheHit: data.cacheHit,
          errorMessage: null,
          resultSnapshot: {
            ...data,
            question: text,
            rows: snapshotRows,
          },
        });
        logValidation({
          question: text,
          outcome: 'passed',
          detail: datasetName ? `SELECT on ${datasetName}` : 'SELECT on default dataset',
        });
      }
    },
    [activeDataset, upsert, activate, run, addToHistory, logValidation],
  );

  // Record guardrail / execution failures for the Security Center.
  useEffect(() => {
    if (state.status !== 'error' || !state.error) return;
    const err = state.error;
    const detail = String(err.detail ?? err.message ?? err.title ?? 'Request failed');
    const haystack = `${err.title ?? ''} ${detail}`;
    const blocked =
      err.kind === 'unsafe' ||
      err.kind === 'blocked' ||
      /guardrail|not allowed|not permitted|blocked|unsafe|only select|allow-list|forbidden/i.test(haystack);
    logValidation({
      question: pendingRef.current.question,
      outcome: blocked ? 'blocked' : 'failed',
      detail: detail.slice(0, 160),
    });
    if (pendingRef.current.question) {
      addToHistory({
        queryId: `err_${Date.now()}`,
        question: pendingRef.current.question,
        prompt: pendingRef.current.question,
        sql: err.sql ?? null,
        status: 'failed',
        dataset: pendingRef.current.dataset ?? null,
        chartType: null,
        rows: 0,
        ms: pendingRef.current.startedAt ? Date.now() - pendingRef.current.startedAt : null,
        cacheHit: false,
        errorMessage: detail,
        resultSnapshot: null,
      });
    }
  }, [state.status, state.error, logValidation, addToHistory]);

  /** Jump to the Query Analyzer, select the dataset and run the prompt. */
  const launch = useCallback(
    (prompt, datasetOrName = null) => {
      let target = null;
      if (datasetOrName && typeof datasetOrName === 'object') target = datasetOrName;
      else if (typeof datasetOrName === 'string') target = datasetItems.find((d) => d.tableName === datasetOrName) ?? null;
      navigate('/query');
      runPrompt(prompt, target);
    },
    [datasetItems, navigate, runPrompt],
  );


  const reopenResult = useCallback(
    (entry) => {
      if (!entry?.resultSnapshot) {
        launch(entry.question, entry.dataset ?? null);
        return;
      }
      if (entry.dataset) {
        const found = datasetItems.find((d) => d.tableName === entry.dataset) ?? null;
        if (found) upsert(found);
        else activate(entry.dataset);
      } else {
        activate(null);
      }
      setQuestion(entry.question);
      setLastRun({ question: entry.question, dataset: entry.dataset ?? null });
      restore(entry.resultSnapshot);
      navigate('/query');
    },
    [datasetItems, upsert, activate, restore, navigate, launch],
  );

  const prefillQuery = useCallback(
    (prompt, datasetOrName = null) => {
      let target = null;
      if (datasetOrName && typeof datasetOrName === 'object') target = datasetOrName;
      else if (typeof datasetOrName === 'string') target = datasetItems.find((d) => d.tableName === datasetOrName) ?? null;

      if (target) {
        upsert(target);
      } else {
        activate(null);
      }
      setQuestion(String(prompt ?? '').trim());
      navigate('/query');
    },
    [datasetItems, upsert, activate, navigate],
  );

  const queryTable = useCallback(
    (table, customPrompt) => {
      if (table.uploaded) {
        const known = datasetItems.find((d) => d.tableName === table.name);
        const dataset = known ?? {
          tableName: table.name,
          rowCount: null,
          columns: table.columns.map((c) => ({ name: c.name, type: c.type })),
          suggestedPrompts: [],
          uploadedAt: Date.now(),
        };
        const suggested =
          customPrompt ||
          dataset.suggestedPrompts?.[0] ||
          `Summarize the key metrics and top records in ${table.name}`;
        prefillQuery(suggested, dataset);
      } else {
        const suggested =
          customPrompt ||
          `Show the top 10 rows and key summary metrics from the ${table.name} table`;
        prefillQuery(suggested, null);
      }
    },
    [datasetItems, prefillQuery],
  );

  const useDataset = useCallback(
    (name) => {
      activate(name);
      navigate('/query');
    },
    [activate, navigate],
  );

  const handleUploaded = useCallback(
    (dataset) => {
      upsert({ ...dataset, uploadedAt: Date.now() });
      refreshSchema();
    },
    [upsert, refreshSchema],
  );

  const selectDataset = useCallback((name) => activate(name), [activate]);

  const saveQuery = useCallback(
    (prompt, dataset) => saved.save({ prompt, dataset }),
    [saved],
  );

  const counts = {
    datasets: 1 + datasetItems.length,
    history: history.items.length,
    saved: saved.items.length,
  };
  const loading = state.status === 'loading';

  // ------------------------------------------------------------ pages
  let page;
  switch (path) {
    case '/query':
      page = (
        <QueryPage
          state={state}
          loading={loading}
          question={question}
          onQuestionChange={setQuestion}
          onRun={(text) => runPrompt(text)}
          onDismiss={dismiss}
          datasets={datasets}
          activeDataset={activeDataset}
          onSelectDataset={selectDataset}
          onUploaded={handleUploaded}
          lastRun={lastRun}
          isSaved={saved.isSaved}
          onSave={saveQuery}
          settings={settings}
        />
      );
      break;
    case '/data-sources':
      page = (
        <DataSourcesPage
          schema={schema}
          datasets={datasets}
          activeName={activeDataset ? activeDataset.tableName : null}
          loading={loading}
          onUseDataset={useDataset}
          onForget={forgetDataset}
          onUploaded={handleUploaded}
          onRefresh={refreshSchema}
        />
      );
      break;
    case '/schema':
      page = <SchemaPage schema={schema} datasets={datasets} onRefresh={refreshSchema} onQueryTable={queryTable} loading={loading} />;
      break;
    case '/history':
      page = (
        <HistoryPage
          history={history}
          datasets={datasets}
          isSaved={saved.isSaved}
          onRerun={launch}
          onReopen={reopenResult}
          onSave={saveQuery}
          loading={loading}
        />
      );
      break;
    case '/saved':
      page = <SavedPage saved={saved} datasets={datasets} onRun={launch} loading={loading} />;
      break;
    case '/security':
      page = <SecurityPage schema={schema} datasets={datasets} history={history} validationLog={validationLog} onLogValidation={logValidation} />;
      break;
    case '/settings':
      page = (
        <SettingsPage
          settings={settings}
          onUpdate={updateSettings}
          onReset={resetSettings}
          health={health}
          schema={schema}
          onRefreshSchema={refreshSchema}
          counts={{
            history: history.items.length,
            saved: saved.items.length,
            datasets: datasetItems.length,
            validation: validationLog.length,
          }}
          onClearHistory={history.clear}
          onClearSaved={saved.clear}
          onClearDatasets={forgetAllDatasets}
          onClearValidation={clearValidation}
        />
      );
      break;
    default:
      page = (
        <DashboardPage
          history={history}
          datasets={datasets}
          activeDataset={activeDataset}
          schema={schema}
          saved={saved}
          loading={loading}
          onLaunch={launch}
          onUploaded={handleUploaded}
          onUseDataset={useDataset}
        />
      );
  }

  return (
    <div className="min-h-screen lg:flex">
      <Sidebar
        health={health}
        counts={counts}
        collapsed={collapsed}
        onToggleCollapsed={() => setCollapsed((c) => !c)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileBar health={health} onOpen={() => setMobileOpen(true)} />
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-16 pt-6 sm:px-6 lg:px-8">{page}</main>
        <footer className="px-4 pb-8 text-center font-mono text-[11px] text-slate-600">
          AI-generated SQL runs on a read-only PostgreSQL role &middot; AST-validated &middot; capped at 500 rows
        </footer>
      </div>
    </div>
  );
}
