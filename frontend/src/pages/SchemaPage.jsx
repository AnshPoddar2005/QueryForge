import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Check,
  Columns,
  Copy,
  Database,
  Eye,
  FileSpreadsheet,
  GitBranch,
  Key,
  Layers,
  Link2,
  Loader2,
  Network,
  RefreshCw,
  Search,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { previewDatasetRows } from '../api/datasetsApi.js';
import { timeAgo } from '../lib/format.js';
import { BTN, BTN_PRIMARY, Badge, CARD, EmptyPanel, INPUT, PageHeader, Segmented } from '../shell/ui.jsx';

const TABS = [
  { value: 'columns', label: 'Columns & Types' },
  { value: 'preview', label: 'Preview (50-100 rows)' },
  { value: 'relationships', label: 'Relationships' },
];

const PREVIEW_LIMITS = [
  { value: 50, label: '50 rows' },
  { value: 100, label: '100 rows' },
];

function formatCreatedDate(ts) {
  if (!ts) return 'Built-in schema';
  try {
    const d = new Date(ts);
    return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} (${timeAgo(ts)})`;
  } catch {
    return timeAgo(ts);
  }
}

export default function SchemaPage({ schema, datasets = [], onRefresh, onQueryTable, loading }) {
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all'); // 'all' | 'builtin' | 'csv'
  const [selected, setSelected] = useState(null);
  const [activeTab, setActiveTab] = useState('columns');
  const [copiedName, setCopiedName] = useState(null);

  // Preview tab state (50 or 100 rows)
  const [previewLimit, setPreviewLimit] = useState(50);
  const [previewSearch, setPreviewSearch] = useState('');
  const [previewCache, setPreviewCache] = useState({}); // key `${table}:${limit}` -> { status, rows, columns, ms, error }

  const tables = schema.tables;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tables.filter((t) => {
      if (sourceFilter === 'builtin' && t.uploaded) return false;
      if (sourceFilter === 'csv' && !t.uploaded) return false;
      if (!q) return true;
      return t.name.toLowerCase().includes(q) || t.columns.some((c) => c.name.toLowerCase().includes(q));
    });
  }, [tables, search, sourceFilter]);

  const current = tables.find((t) => t.name === selected) ?? filtered[0] ?? null;

  // Match uploaded dataset metadata (rowCount, uploadedAt, suggestedPrompts) if available
  const datasetMeta = useMemo(() => {
    if (!current) return null;
    return datasets.find((d) => d.tableName === current.name) ?? null;
  }, [current, datasets]);

  // Compute outgoing foreign keys and incoming references across all tables
  const relationships = useMemo(() => {
    if (!current) return { outgoing: [], incoming: [] };

    const outgoing = current.columns
      .filter((c) => c.references)
      .map((c) => {
        const [targetTable, targetCol] = String(c.references).split('.');
        return {
          fromColumn: c.name,
          rawTarget: c.references,
          targetTable: targetTable || c.references,
          targetColumn: targetCol || 'id',
        };
      });

    const incoming = [];
    tables.forEach((other) => {
      if (other.name === current.name) return;
      other.columns.forEach((col) => {
        if (!col.references) return;
        const [refTable, refCol] = String(col.references).split('.');
        if (refTable === current.name) {
          incoming.push({
            sourceTable: other.name,
            sourceColumn: col.name,
            targetColumn: refCol || 'id',
          });
        }
      });
    });

    return { outgoing, incoming };
  }, [current, tables]);

  // Suggested prompt for "Query this dataset"
  const suggestedPrompt = useMemo(() => {
    if (!current) return '';
    if (datasetMeta?.suggestedPrompts?.[0]) return datasetMeta.suggestedPrompts[0];
    const cols = current.columns.map((c) => c.name);
    if (current.uploaded) {
      return cols.length >= 2
        ? `Summarize ${current.name} grouped by ${cols[0]} with totals and row counts`
        : `Show summary statistics and top rows from ${current.name}`;
    }
    return `Show the top 10 records and key summary metrics from ${current.name}`;
  }, [current, datasetMeta]);

  // Fetch 50-100 rows when Preview tab is active
  const previewKey = current ? `${current.name}:${previewLimit}` : null;
  const currentPreview = previewKey ? previewCache[previewKey] : null;

  useEffect(() => {
    if (activeTab !== 'preview' || !current || !previewKey) return;
    if (currentPreview && (currentPreview.status === 'loading' || currentPreview.status === 'ready')) return;

    let cancelled = false;
    setPreviewCache((prev) => ({
      ...prev,
      [previewKey]: { status: 'loading', rows: [], columns: [], ms: null, error: null },
    }));

    previewDatasetRows(current.name, current.uploaded, previewLimit)
      .then((res) => {
        if (cancelled) return;
        const cols =
          res.columns && res.columns.length > 0
            ? res.columns
            : res.rows[0]
            ? Object.keys(res.rows[0])
            : current.columns.map((c) => c.name);
        setPreviewCache((prev) => ({
          ...prev,
          [previewKey]: {
            status: 'ready',
            rows: res.rows,
            columns: cols,
            ms: res.ms,
            error: null,
          },
        }));
      })
      .catch((err) => {
        if (cancelled) return;
        setPreviewCache((prev) => ({
          ...prev,
          [previewKey]: {
            status: 'error',
            rows: [],
            columns: [],
            ms: null,
            error: err?.message || 'Failed to load table preview.',
          },
        }));
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, current, previewKey, previewLimit, currentPreview]);

  const filteredPreviewRows = useMemo(() => {
    const rows = currentPreview?.rows ?? [];
    const q = previewSearch.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => Object.values(r ?? {}).some((v) => String(v ?? '').toLowerCase().includes(q)));
  }, [currentPreview, previewSearch]);

  function handleCopyTableName(name) {
    navigator.clipboard?.writeText(name);
    setCopiedName(name);
    setTimeout(() => setCopiedName((cur) => (cur === name ? null : cur)), 2000);
  }

  function handleSelectTable(name) {
    setSelected(name);
    setPreviewSearch('');
  }

  const busy = schema.status === 'loading' || schema.status === 'refreshing';
  const totalRelationships = relationships.outgoing.length + relationships.incoming.length;

  return (
    <div>
      <PageHeader
        icon={Network}
        title="Schema Explorer"
        subtitle="Inspect tables, column types, row previews, and foreign-key relationships across your database."
        actions={
          <button type="button" className={BTN} onClick={onRefresh} disabled={busy}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Refresh schema
          </button>
        }
      />

      {schema.status === 'error' && tables.length === 0 ? (
        <EmptyPanel
          icon={Network}
          title="Could not load the schema"
          action={
            <button type="button" className={BTN_PRIMARY} onClick={onRefresh}>
              Try again
            </button>
          }
        >
          {schema.error}
        </EmptyPanel>
      ) : schema.status === 'loading' && tables.length === 0 ? (
        <div className="flex items-center gap-2 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
          Loading schema...
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* LEFT PANEL: All Available Tables */}
          <aside className={`${CARD} flex flex-col lg:col-span-4 xl:col-span-3`}>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tables or columns..."
                aria-label="Search tables or columns"
                className={`${INPUT} !pl-9 !text-xs`}
              />
            </div>

            <div className="mt-3 flex items-center gap-1.5">
              {[
                { id: 'all', label: `All (${tables.length})` },
                { id: 'builtin', label: `Built-in (${tables.filter((t) => !t.uploaded).length})` },
                { id: 'csv', label: `CSV (${tables.filter((t) => t.uploaded).length})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSourceFilter(f.id)}
                  className={`flex-1 rounded-lg border px-2 py-1 font-mono text-[11px] transition ${
                    sourceFilter === f.id
                      ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                      : 'border-slate-800 bg-slate-950/50 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <ul className="mt-3 max-h-[64vh] space-y-1 overflow-y-auto pr-1">
              {filtered.length === 0 && (
                <li className="px-2 py-6 text-center text-xs text-slate-500">No matching tables found.</li>
              )}
              {filtered.map((t) => {
                const active = current && current.name === t.name;
                return (
                  <li key={t.name}>
                    <button
                      type="button"
                      onClick={() => handleSelectTable(t.name)}
                      aria-current={active ? 'true' : undefined}
                      className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
                        active
                          ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200 shadow-sm'
                          : 'border-transparent text-slate-300 hover:bg-slate-800/60 hover:text-white'
                      }`}
                    >
                      {t.uploaded ? (
                        <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      ) : (
                        <Database className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                      )}
                      <span className="min-w-0 flex-1 truncate font-mono text-xs">{t.name}</span>
                      <span className="rounded-md bg-slate-950/70 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                        {t.columns.length}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>

          {/* MAIN PANEL: Overview, Actions, Columns, 50-100 Row Preview & Relationships */}
          <section className="space-y-5 lg:col-span-8 xl:col-span-9">
            {!current ? (
              <div className={CARD}>
                <div className="text-sm text-slate-500">Select a table from the left panel to inspect its schema.</div>
              </div>
            ) : (
              <>
                {/* Top Header + Actions Card */}
                <div className={CARD}>
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h2 className="truncate font-mono text-lg font-semibold text-white">{current.name}</h2>
                        {current.uploaded ? (
                          <Badge tone="emerald">uploaded CSV</Badge>
                        ) : (
                          <Badge tone="cyan">built-in PostgreSQL</Badge>
                        )}
                      </div>
                      <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-400">
                        <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        <span className="truncate">
                          Suggested prompt: <span className="italic text-slate-300">&ldquo;{suggestedPrompt}&rdquo;</span>
                        </span>
                      </div>
                    </div>

                    {/* Actions: Copy table name | Refresh schema | Query this dataset */}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className={BTN}
                        onClick={() => handleCopyTableName(current.name)}
                        title="Copy exact table name"
                      >
                        {copiedName === current.name ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedName === current.name ? 'Copied' : 'Copy table name'}
                      </button>

                      <button type="button" className={BTN} onClick={onRefresh} disabled={busy}>
                        <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                        Refresh schema
                      </button>

                      <button
                        type="button"
                        className={BTN_PRIMARY}
                        disabled={loading}
                        onClick={() => onQueryTable(current, suggestedPrompt)}
                      >
                        <Terminal className="h-3.5 w-3.5" />
                        Query this dataset
                      </button>
                    </div>
                  </div>

                  {/* Overview Metadata Strip: Row count, Source, Creation date, Columns */}
                  <div className="mt-5 grid gap-3 border-t border-slate-800/80 pt-4 sm:grid-cols-2 xl:grid-cols-4">
                    <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 px-3.5 py-2.5">
                      <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-500">
                        <Layers className="h-3 w-3 text-emerald-400" />
                        Row count
                      </div>
                      <div className="mt-1 font-mono text-sm font-semibold text-white">
                        {datasetMeta?.rowCount != null
                          ? datasetMeta.rowCount.toLocaleString('en-US')
                          : currentPreview?.status === 'ready'
                          ? `${currentPreview.rows.length}${currentPreview.rows.length >= previewLimit ? '+' : ''}`
                          : current.uploaded
                          ? 'Indexed in PG'
                          : 'Managed table'}
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 px-3.5 py-2.5">
                      <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-500">
                        <Database className="h-3 w-3 text-cyan-400" />
                        Source
                      </div>
                      <div className="mt-1 truncate font-mono text-sm font-semibold text-white">
                        {current.uploaded ? 'CSV Upload (24h TTL)' : 'PostgreSQL · nl2sql'}
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 px-3.5 py-2.5">
                      <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-500">
                        <Calendar className="h-3 w-3 text-amber-400" />
                        Creation date
                      </div>
                      <div className="mt-1 truncate font-mono text-xs font-medium text-slate-200">
                        {formatCreatedDate(datasetMeta?.uploadedAt)}
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 px-3.5 py-2.5">
                      <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-500">
                        <Columns className="h-3 w-3 text-emerald-400" />
                        Columns &amp; FKs
                      </div>
                      <div className="mt-1 font-mono text-sm font-semibold text-white">
                        {current.columns.length} cols &middot; {totalRelationships} rels
                      </div>
                    </div>
                  </div>
                </div>

                {/* Main Content Card with Segmented Tabs */}
                <div className={CARD}>
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <Segmented
                      value={activeTab}
                      onChange={setActiveTab}
                      ariaLabel="Schema inspector view"
                      options={TABS.map((tab) =>
                        tab.value === 'relationships'
                          ? { ...tab, label: `Relationships (${totalRelationships})` }
                          : tab,
                      )}
                    />

                    {activeTab === 'preview' && (
                      <div className="flex flex-wrap items-center gap-2">
                        <Segmented
                          value={previewLimit}
                          options={PREVIEW_LIMITS}
                          onChange={setPreviewLimit}
                          ariaLabel="Preview row limit"
                        />
                        <div className="relative">
                          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-500" />
                          <input
                            value={previewSearch}
                            onChange={(e) => setPreviewSearch(e.target.value)}
                            placeholder="Filter preview rows..."
                            className={`${INPUT} !py-1 !pl-8 !text-xs`}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* TAB 1: COLUMNS & DATA TYPES */}
                  {activeTab === 'columns' && (
                    <div className="overflow-x-auto rounded-xl border border-slate-800/80">
                      <table className="min-w-full text-left text-sm">
                        <thead className="bg-slate-950/70 font-mono text-[11px] uppercase tracking-wider text-slate-500">
                          <tr>
                            <th className="px-4 py-2.5 font-medium">#</th>
                            <th className="px-4 py-2.5 font-medium">Column</th>
                            <th className="px-4 py-2.5 font-medium">Data Type</th>
                            <th className="px-4 py-2.5 font-medium">Constraints &amp; Keys</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/80">
                          {current.columns.map((c, idx) => (
                            <tr key={c.name} className="hover:bg-slate-800/30">
                              <td className="px-4 py-2.5 font-mono text-xs text-slate-500">{idx + 1}</td>
                              <td className="px-4 py-2.5 font-mono text-xs font-medium text-slate-100">{c.name}</td>
                              <td className="px-4 py-2.5 font-mono text-xs text-emerald-300">{c.type || 'TEXT'}</td>
                              <td className="px-4 py-2.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {c.primaryKey && (
                                    <Badge tone="amber">
                                      <Key className="h-3 w-3" />
                                      PRIMARY KEY
                                    </Badge>
                                  )}
                                  {c.references && (
                                    <Badge tone="cyan">
                                      <Link2 className="h-3 w-3" />
                                      FK &rarr; {c.references}
                                    </Badge>
                                  )}
                                  {!c.nullable && <Badge>NOT NULL</Badge>}
                                  {c.nullable && !c.primaryKey && !c.references && (
                                    <span className="font-mono text-[11px] text-slate-600">nullable</span>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* TAB 2: PREVIEW (FIRST 50-100 ROWS) */}
                  {activeTab === 'preview' && (
                    <div>
                      {(!currentPreview || currentPreview.status === 'loading') && (
                        <div className="flex items-center gap-2 py-10 text-xs text-slate-400">
                          <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                          Loading first {previewLimit} rows from {current.name}...
                        </div>
                      )}

                      {currentPreview?.status === 'error' && (
                        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-300">
                          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                          <span>{currentPreview.error}</span>
                        </div>
                      )}

                      {currentPreview?.status === 'ready' && (
                        <>
                          <div className="mb-3 flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-400">
                            <Eye className="h-3.5 w-3.5 text-emerald-400" />
                            <span>
                              Showing {filteredPreviewRows.length} of {currentPreview.rows.length} fetched rows (limit {previewLimit})
                            </span>
                            {currentPreview.ms != null && <span>&middot; {currentPreview.ms} ms</span>}
                          </div>

                          {filteredPreviewRows.length === 0 ? (
                            <div className="rounded-xl border border-slate-800/80 py-8 text-center text-xs text-slate-500">
                              No rows match your filter.
                            </div>
                          ) : (
                            <div className="max-h-[55vh] overflow-auto rounded-xl border border-slate-800/90">
                              <table className="min-w-full text-left text-xs">
                                <thead className="sticky top-0 bg-slate-950 font-mono text-[11px] uppercase tracking-wider text-slate-400">
                                  <tr>
                                    <th className="border-b border-slate-800 px-3 py-2 font-medium text-slate-600">#</th>
                                    {currentPreview.columns.map((col) => (
                                      <th
                                        key={col}
                                        className="whitespace-nowrap border-b border-slate-800 px-3 py-2 font-medium"
                                      >
                                        {col}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-800/70 font-mono text-[11px] text-slate-200">
                                  {filteredPreviewRows.map((row, rIdx) => (
                                    <tr key={rIdx} className="hover:bg-slate-800/40">
                                      <td className="px-3 py-2 text-slate-600">{rIdx + 1}</td>
                                      {currentPreview.columns.map((col) => (
                                        <td key={col} className="max-w-[240px] truncate whitespace-nowrap px-3 py-2">
                                          {row?.[col] === null || row?.[col] === undefined ? (
                                            <span className="text-slate-600">NULL</span>
                                          ) : (
                                            String(row[col])
                                          )}
                                        </td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  {/* TAB 3: RELATIONSHIPS & FOREIGN KEYS */}
                  {activeTab === 'relationships' && (
                    <div className="space-y-6">
                      {totalRelationships === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/40 p-6 text-center">
                          <GitBranch className="mx-auto h-6 w-6 text-slate-500" />
                          <div className="mt-2 text-sm font-medium text-slate-200">No foreign-key relationships detected</div>
                          <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
                            {current.uploaded
                              ? 'Uploaded CSV datasets are standalone flat tables without foreign-key constraints.'
                              : 'This table has no outgoing foreign keys or incoming references from other tables.'}
                          </p>
                        </div>
                      ) : (
                        <div className="grid gap-5 md:grid-cols-2">
                          <div>
                            <div className="mb-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-slate-400">
                              Outgoing Foreign Keys ({relationships.outgoing.length})
                            </div>
                            {relationships.outgoing.length === 0 ? (
                              <div className="rounded-xl border border-slate-800/80 bg-slate-950/40 p-4 text-xs text-slate-500">
                                No outgoing foreign keys on this table.
                              </div>
                            ) : (
                              <ul className="space-y-2">
                                {relationships.outgoing.map((rel) => (
                                  <li
                                    key={`${rel.fromColumn}-${rel.rawTarget}`}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-950/60 px-3.5 py-2.5 font-mono text-xs"
                                  >
                                    <div className="flex items-center gap-2">
                                      <span className="text-slate-200">
                                        {current.name}.<strong className="text-emerald-300">{rel.fromColumn}</strong>
                                      </span>
                                      <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
                                      <span className="text-cyan-300">{rel.rawTarget}</span>
                                    </div>
                                    {tables.some((t) => t.name === rel.targetTable) && (
                                      <button
                                        type="button"
                                        className={BTN}
                                        onClick={() => handleSelectTable(rel.targetTable)}
                                      >
                                        Open {rel.targetTable}
                                      </button>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>

                          <div>
                            <div className="mb-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-slate-400">
                              Referenced By ({relationships.incoming.length})
                            </div>
                            {relationships.incoming.length === 0 ? (
                              <div className="rounded-xl border border-slate-800/80 bg-slate-950/40 p-4 text-xs text-slate-500">
                                No other tables reference {current.name}.
                              </div>
                            ) : (
                              <ul className="space-y-2">
                                {relationships.incoming.map((rel) => (
                                  <li
                                    key={`${rel.sourceTable}.${rel.sourceColumn}`}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-950/60 px-3.5 py-2.5 font-mono text-xs"
                                  >
                                    <div className="flex items-center gap-2">
                                      <span className="text-cyan-300">
                                        {rel.sourceTable}.{rel.sourceColumn}
                                      </span>
                                      <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
                                      <span className="text-slate-200">
                                        {current.name}.<strong className="text-emerald-300">{rel.targetColumn}</strong>
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      className={BTN}
                                      onClick={() => handleSelectTable(rel.sourceTable)}
                                    >
                                      Open {rel.sourceTable}
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}