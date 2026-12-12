import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookmarkCheck,
  BookmarkPlus,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Code2,
  Copy,
  Database,
  ExternalLink,
  History,
  RotateCcw,
  Search,
  Trash2,
  Zap,
} from 'lucide-react';
import { timeAgo } from '../lib/format.js';
import { BTN, BTN_PRIMARY, Badge, ConfirmButton, EmptyPanel, INPUT, PageHeader, Segmented, StatCard } from '../shell/ui.jsx';

const STATUS_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'success', label: 'Success' },
  { value: 'failed', label: 'Failed' },
];

const DATE_OPTIONS = [
  { value: 'all', label: 'All time' },
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7d' },
  { value: '30d', label: 'Last 30d' },
];

const PAGE_SIZE = 8;

function formatDuration(ms) {
  if (!Number.isFinite(ms)) return '\u2014';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

function formatTimestamp(ts) {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export default function HistoryPage({ history, datasets, isSaved, onRerun, onReopen, onSave, loading }) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'success' | 'failed'
  const [dateFilter, setDateFilter] = useState('all'); // 'all' | 'today' | '7d' | '30d'
  const [datasetFilter, setDatasetFilter] = useState('all');
  const [expandedId, setExpandedId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [page, setPage] = useState(1);

  const items = history.items;

  // Reset to page 1 whenever search or filters change
  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, dateFilter, datasetFilter]);

  const datasetNames = useMemo(() => {
    const set = new Set();
    items.forEach((i) => {
      if (i.dataset) set.add(i.dataset);
    });
    return [...set];
  }, [items]);

  const summary = useMemo(() => {
    const total = items.length;
    const succeeded = items.filter((i) => i.status !== 'failed').length;
    const failed = total - succeeded;
    const durations = items.map((i) => i.ms).filter((n) => Number.isFinite(n));
    const avgMs = durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null;
    return { total, succeeded, failed, avgMs };
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    return items.filter((i) => {
      if (statusFilter === 'success' && i.status === 'failed') return false;
      if (statusFilter === 'failed' && i.status !== 'failed') return false;

      if (dateFilter === 'today' && (i.at ?? 0) < startOfToday.getTime()) return false;
      if (dateFilter === '7d' && now - (i.at ?? 0) > 7 * 24 * 60 * 60 * 1000) return false;
      if (dateFilter === '30d' && now - (i.at ?? 0) > 30 * 24 * 60 * 60 * 1000) return false;

      if (datasetFilter === 'default' && i.dataset) return false;
      if (datasetFilter !== 'all' && datasetFilter !== 'default' && i.dataset !== datasetFilter) return false;

      if (!q) return true;
      return (
        i.question.toLowerCase().includes(q) ||
        (i.sql ?? '').toLowerCase().includes(q) ||
        (i.queryId ?? '').toLowerCase().includes(q) ||
        (i.dataset ?? '').toLowerCase().includes(q)
      );
    });
  }, [items, search, statusFilter, dateFilter, datasetFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, safePage]);

  function handleCopySql(id, sql) {
    if (!sql) return;
    navigator.clipboard?.writeText(sql);
    setCopiedId(id);
    setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 2000);
  }

  return (
    <div>
      <PageHeader
        icon={History}
        title="Query History"
        subtitle="Audit log of natural-language questions, generated SQL, execution latency, and cached result previews."
        actions={
          <ConfirmButton icon={Trash2} onConfirm={history.clear} disabled={items.length === 0}>
            Clear history
          </ConfirmButton>
        }
      />

      {/* Summary KPI Strip */}
      {items.length > 0 && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard icon={History} label="Total logged queries" value={summary.total} hint="stored in workspace log" />
          <StatCard
            icon={CheckCircle2}
            label="Succeeded"
            value={summary.succeeded}
            hint={summary.total ? `${Math.round((summary.succeeded / summary.total) * 100)}% success rate` : ''}
          />
          <StatCard
            icon={AlertCircle}
            label="Failed / Blocked"
            value={summary.failed}
            hint="logged with error diagnostics"
          />
          <StatCard
            icon={Clock}
            label="Avg execution time"
            value={formatDuration(summary.avgMs)}
            hint="end-to-end query latency"
          />
        </div>
      )}

      {items.length === 0 ? (
        <EmptyPanel icon={History} title="No queries recorded yet">
          Questions you run in the Query Analyzer will appear here with generated SQL, execution status, duration, and instant result preview.
        </EmptyPanel>
      ) : (
        <>
          {/* Filter & Search Toolbar */}
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <div className="relative min-w-[230px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search questions, SQL, query ID, or table..."
                aria-label="Search query history"
                className={`${INPUT} !pl-9 !text-xs`}
              />
            </div>

            <Segmented value={statusFilter} options={STATUS_OPTIONS} onChange={setStatusFilter} ariaLabel="Filter by execution status" />
            <Segmented value={dateFilter} options={DATE_OPTIONS} onChange={setDateFilter} ariaLabel="Filter by date range" />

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

          {/* Results Count & Page Indicator */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-500">
            <span>
              Showing {filtered.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1}&ndash;
              {Math.min(safePage * PAGE_SIZE, filtered.length)} of {filtered.length} matching queries
            </span>
            {totalPages > 1 && (
              <span>
                Page {safePage} of {totalPages}
              </span>
            )}
          </div>

          {filtered.length === 0 ? (
            <EmptyPanel icon={Search} title="No matching queries">
              Try adjusting your search keywords, execution status, or date range filter.
            </EmptyPanel>
          ) : (
            <ul className="space-y-3">
              {paginated.map((q) => {
                const dataset = q.dataset ?? null;
                const known = !dataset || datasets.some((d) => d.tableName === dataset);
                const saved = isSaved(q.question, dataset);
                const isFailed = q.status === 'failed';
                const isExpanded = expandedId === q.id;
                const hasPreview = Boolean(q.resultSnapshot);

                return (
                  <li
                    key={q.id}
                    className={`rounded-2xl border bg-slate-900/60 p-4 transition ${
                      isFailed ? 'border-rose-500/30' : 'border-slate-800/80 hover:border-slate-700/90'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {isFailed ? (
                            <Badge tone="rose">
                              <AlertCircle className="h-3 w-3" />
                              failed
                            </Badge>
                          ) : (
                            <Badge tone="emerald">
                              <CheckCircle2 className="h-3 w-3" />
                              success
                            </Badge>
                          )}
                          <span className="text-sm font-semibold leading-snug text-slate-100">{q.question}</span>
                        </div>

                        {/* Metadata Row: Query ID, Duration, Rows, Cache, Dataset/Tables, Timestamp */}
                        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 font-mono text-[11px] text-slate-400">
                          <span className="text-slate-500" title="Query ID">
                            #{String(q.queryId).slice(0, 12)}
                          </span>
                          <span className="inline-flex items-center gap-1 text-slate-300">
                            <Clock className="h-3 w-3 text-emerald-400" />
                            {formatDuration(q.ms)}
                          </span>
                          {!isFailed && q.chartType && <Badge>{q.chartType}</Badge>}
                          {!isFailed && <span>{q.rows} rows</span>}
                          {q.cacheHit && (
                            <span className="inline-flex items-center gap-1 text-emerald-300">
                              <Zap className="h-3 w-3" />
                              cached
                            </span>
                          )}
                          <Badge tone={dataset ? 'emerald' : 'cyan'}>
                            <Database className="h-3 w-3" />
                            {dataset ?? 'nl2sql (default)'}
                          </Badge>
                          {!known && <Badge tone="amber">dataset expired</Badge>}
                          <span className="inline-flex items-center gap-1 text-slate-500" title={formatTimestamp(q.at)}>
                            <Calendar className="h-3 w-3" />
                            {formatTimestamp(q.at)} &middot; {timeAgo(q.at)}
                          </span>
                        </div>

                        {isFailed && q.errorMessage && (
                          <div className="mt-2.5 rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-1.5 font-mono text-xs text-rose-300">
                            {q.errorMessage}
                          </div>
                        )}
                      </div>

                      {/* Action Buttons */}
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          className={BTN}
                          onClick={() => setExpandedId(isExpanded ? null : q.id)}
                        >
                          <Code2 className={`h-3.5 w-3.5 ${isExpanded ? 'text-emerald-400' : ''}`} />
                          {isExpanded ? 'Hide details' : 'Query details'}
                          {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        </button>

                        {hasPreview && onReopen && (
                          <button
                            type="button"
                            className={BTN}
                            onClick={() => onReopen(q)}
                            title="Reopen cached result chart and table in Query Analyzer"
                          >
                            <ExternalLink className="h-3.5 w-3.5 text-emerald-400" />
                            Reopen results
                          </button>
                        )}

                        {!isFailed && (
                          <button type="button" className={BTN} disabled={saved} onClick={() => onSave(q.question, dataset)}>
                            {saved ? (
                              <BookmarkCheck className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <BookmarkPlus className="h-3.5 w-3.5" />
                            )}
                            {saved ? 'Saved' : 'Save'}
                          </button>
                        )}

                        <button
                          type="button"
                          className={BTN_PRIMARY}
                          disabled={loading || !known}
                          title={known ? 'Execute this question again in Query Analyzer' : 'CSV dataset expired'}
                          onClick={() => onRerun(q.question, dataset)}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Rerun
                        </button>

                        <button
                          type="button"
                          className={`${BTN} !px-2`}
                          onClick={() => history.remove(q.id)}
                          aria-label="Delete history entry"
                          title="Remove from history"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Expandable Query Details Drawer */}
                    {isExpanded && (
                      <div className="mt-4 space-y-3 rounded-xl border border-slate-800 bg-slate-950/80 p-4">
                        <div className="grid gap-3 sm:grid-cols-3">
                          <div>
                            <div className="font-mono text-[10px] uppercase tracking-wider text-slate-500">Query ID</div>
                            <div className="mt-0.5 truncate font-mono text-xs text-slate-200">{q.queryId}</div>
                          </div>
                          <div>
                            <div className="font-mono text-[10px] uppercase tracking-wider text-slate-500">Execution Status &amp; Duration</div>
                            <div className="mt-0.5 font-mono text-xs text-slate-200">
                              {q.status.toUpperCase()} &middot; {formatDuration(q.ms)}
                            </div>
                          </div>
                          <div>
                            <div className="font-mono text-[10px] uppercase tracking-wider text-slate-500">Referenced Tables</div>
                            <div className="mt-1 flex flex-wrap gap-1">
                              {(q.tables && q.tables.length > 0 ? q.tables : [dataset ?? 'default']).map((tbl) => (
                                <Badge key={tbl} tone="cyan">
                                  {tbl}
                                </Badge>
                              ))}
                            </div>
                          </div>
                        </div>

                        <div>
                          <div className="font-mono text-[10px] uppercase tracking-wider text-slate-500">Original Question</div>
                          <div className="mt-1 rounded-lg border border-slate-800/80 bg-slate-900/70 px-3 py-2 text-xs text-slate-200">
                            {q.question}
                          </div>
                        </div>

                        <div>
                          <div className="mb-1 flex items-center justify-between">
                            <span className="font-mono text-[10px] uppercase tracking-wider text-slate-500">Generated SQL</span>
                            {q.sql && (
                              <button
                                type="button"
                                className={BTN}
                                onClick={() => handleCopySql(q.id, q.sql)}
                              >
                                {copiedId === q.id ? (
                                  <Check className="h-3 w-3 text-emerald-400" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                                {copiedId === q.id ? 'Copied SQL' : 'Copy SQL'}
                              </button>
                            )}
                          </div>
                          {q.sql ? (
                            <pre className="overflow-x-auto rounded-lg border border-slate-800/90 bg-slate-900/90 p-3 font-mono text-xs leading-relaxed text-emerald-300">
                              {q.sql}
                            </pre>
                          ) : (
                            <div className="rounded-lg border border-slate-800/80 bg-slate-900/50 px-3 py-2 font-mono text-xs text-slate-500">
                              {isFailed ? 'No SQL executed due to validation or generation error.' : 'SQL not captured for this legacy entry.'}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-4">
              <button
                type="button"
                className={BTN}
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Previous
              </button>

              <div className="flex flex-wrap items-center gap-1.5">
                {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setPage(num)}
                    aria-current={num === safePage ? 'page' : undefined}
                    className={`h-8 min-w-[32px] rounded-lg border px-2.5 font-mono text-xs transition ${
                      num === safePage
                        ? 'border-emerald-500/40 bg-emerald-500/15 font-semibold text-emerald-300'
                        : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                    }`}
                  >
                    {num}
                  </button>
                ))}
              </div>

              <button
                type="button"
                className={BTN}
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}