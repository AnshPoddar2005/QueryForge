import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Bookmark,
  CheckCircle2,
  Clock,
  Database,
  FileSpreadsheet,
  History,
  Info,
  Layers,
  Loader2,
  Network,
  RefreshCw,
  ShieldAlert,
  Terminal,
  UploadCloud,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { timeAgo } from '../lib/format.js';
import { useRouter } from '../shell/router.jsx';
import { BTN, BTN_PRIMARY, Badge, CARD, EmptyPanel, PageHeader, SectionTitle, Segmented, StatCard } from '../shell/ui.jsx';

const RANGE_OPTIONS = [
  { value: '24h', label: 'Last 24 Hours', ms: 24 * 60 * 60 * 1000 },
  { value: '7d', label: 'Last 7 Days', ms: 7 * 24 * 60 * 60 * 1000 },
  { value: '30d', label: 'Last 30 Days', ms: 30 * 24 * 60 * 60 * 1000 },
  { value: 'all', label: 'All Time', ms: null },
];

const STATUS_COLORS = {
  Successful: '#10b981', // emerald-500
  Failed: '#f59e0b',     // amber-500
  Blocked: '#f43f5e',    // rose-500
};

function formatExecDuration(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '\u2014';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

function classifyOutcome(item) {
  if (item.status !== 'failed') return 'Successful';
  const msg = String(item.errorMessage || '').toLowerCase();
  if (/ast|blocked|forbidden|select|allow-?list|drop|delete|update|insert|unauthorized|policy/.test(msg)) {
    return 'Blocked';
  }
  return 'Failed';
}

function buildTrendBuckets(items, rangeValue, now) {
  if (rangeValue === '24h') {
    const buckets = [];
    const hourMs = 60 * 60 * 1000;
    const endHour = Math.floor(now / hourMs) * hourMs;
    for (let i = 23; i >= 0; i -= 1) {
      const start = endHour - i * hourMs;
      const d = new Date(start);
      buckets.push({
        start,
        end: start + hourMs,
        label: d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false }),
        Successful: 0,
        Failed: 0,
      });
    }
    items.forEach((q) => {
      const idx = Math.floor((q.at - buckets[0].start) / hourMs);
      if (idx >= 0 && idx < buckets.length) {
        if (q.status === 'failed') buckets[idx].Failed += 1;
        else buckets[idx].Successful += 1;
      }
    });
    return buckets.filter((_, idx) => idx % 3 === 0 || idx === buckets.length - 1);
  }

  const dayMs = 24 * 60 * 60 * 1000;
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();

  let numDays = 7;
  if (rangeValue === '30d') numDays = 30;
  else if (rangeValue === 'all') {
    const earliest = items.reduce((min, q) => (q.at && q.at < min ? q.at : min), todayMs);
    const span = Math.ceil((todayMs - earliest) / dayMs) + 1;
    numDays = Math.min(Math.max(span, 7), 30);
  }

  const buckets = [];
  for (let i = numDays - 1; i >= 0; i -= 1) {
    const start = todayMs - i * dayMs;
    const d = new Date(start);
    buckets.push({
      start,
      end: start + dayMs,
      label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      Successful: 0,
      Failed: 0,
    });
  }

  items.forEach((q) => {
    const idx = Math.floor((q.at - buckets[0].start) / dayMs);
    if (idx >= 0 && idx < buckets.length) {
      if (q.status === 'failed') buckets[idx].Failed += 1;
      else buckets[idx].Successful += 1;
    }
  });

  return buckets;
}

export default function DashboardPage({
  schema,
  datasets = [],
  activeName,
  history,
  savedQueries,
  validationLog,
  onRefresh,
}) {
  const { navigate } = useRouter();
  const [range, setRange] = useState('7d');
  const [lastUpdated, setLastUpdated] = useState(() => Date.now());

  const allHistory = Array.isArray(history?.items) ? history.items : [];
  const allSaved = Array.isArray(savedQueries?.items) ? savedQueries.items : [];
  const allValidations = Array.isArray(validationLog?.entries) ? validationLog.entries : [];

  const ready = schema?.status === 'ready' || schema?.status === 'refreshing';
  const busy = schema?.status === 'loading' || schema?.status === 'refreshing';
  const tables = Array.isArray(schema?.tables) ? schema.tables : [];
  const builtInTables = tables.filter((t) => !t.uploaded);
  const uploadedCsvCount = datasets.length;
  const totalQueryableTables = ready ? tables.length : builtInTables.length + uploadedCsvCount;

  const selectedRangeObj = RANGE_OPTIONS.find((r) => r.value === range) ?? RANGE_OPTIONS[1];

  function handleRefresh() {
    setLastUpdated(Date.now());
    if (typeof onRefresh === 'function') onRefresh();
  }

  // Time-filtered queries + previous-period comparison
  const periodStats = useMemo(() => {
    const now = lastUpdated;
    const windowMs = selectedRangeObj.ms;
    const cutoff = windowMs ? now - windowMs : 0;

    const currentItems = windowMs ? allHistory.filter((q) => (q.at ?? 0) >= cutoff) : allHistory;
    const prevItems = windowMs
      ? allHistory.filter((q) => (q.at ?? 0) >= cutoff - windowMs && (q.at ?? 0) < cutoff)
      : [];

    const total = currentItems.length;
    const succeeded = currentItems.filter((q) => q.status !== 'failed').length;
    const failed = total - succeeded;

    const prevTotal = prevItems.length;
    const deltaPct =
      windowMs && prevTotal > 0 ? Math.round(((total - prevTotal) / prevTotal) * 100) : null;

    const successRate = total > 0 ? Math.round((succeeded / total) * 100) : null;

    // Average database/query execution duration (strictly from recorded executionTimeMs, never /health ping)
    const durations = currentItems.map((q) => q.ms).filter((n) => Number.isFinite(n) && n > 0);
    const avgExecMs = durations.length
      ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
      : null;

    // Redis cache metrics within selected period
    const cacheHits = currentItems.filter((q) => q.status !== 'failed' && q.cacheHit).length;
    const cacheMisses = currentItems.filter((q) => q.status !== 'failed' && !q.cacheHit).length;
    const cacheTotal = cacheHits + cacheMisses;
    const cacheHitRate = cacheTotal > 0 ? Math.round((cacheHits / cacheTotal) * 100) : null;

    // SQL automatic repair metrics (only compute if instrumentation fields exist on recorded items)
    const repairTracked = currentItems.filter(
      (q) => Number.isFinite(q.repairAttempts) || typeof q.repaired === 'boolean',
    );
    const repairAttempts = repairTracked.reduce(
      (sum, q) => sum + (Number.isFinite(q.repairAttempts) ? q.repairAttempts : q.repaired ? 1 : 0),
      0,
    );
    const repairSuccesses = repairTracked.filter(
      (q) => q.status !== 'failed' && ((q.repairAttempts ?? 0) > 0 || q.repaired),
    ).length;

    return {
      currentItems,
      total,
      succeeded,
      failed,
      prevTotal,
      deltaPct,
      successRate,
      avgExecMs,
      cacheHits,
      cacheMisses,
      cacheHitRate,
      hasRepairInstrumentation: repairTracked.length > 0,
      repairAttempts,
      repairSuccessRate:
        repairAttempts > 0 ? Math.round((repairSuccesses / repairAttempts) * 100) : null,
    };
  }, [allHistory, selectedRangeObj, lastUpdated]);

  // Chart 1: Query Execution Trends
  const trendData = useMemo(
    () => buildTrendBuckets(periodStats.currentItems, range, lastUpdated),
    [periodStats.currentItems, range, lastUpdated],
  );

  // Chart 2: Query Status Distribution (Successful, Failed, Blocked)
  const statusDistribution = useMemo(() => {
    const counts = { Successful: 0, Failed: 0, Blocked: 0 };
    periodStats.currentItems.forEach((q) => {
      const bucket = classifyOutcome(q);
      counts[bucket] += 1;
    });
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value, color: STATUS_COLORS[name] }))
      .filter((d) => d.value > 0);
  }, [periodStats.currentItems]);

  // Chart 3: Most Queried Datasets
  const topDatasets = useMemo(() => {
    const map = new Map();
    periodStats.currentItems.forEach((q) => {
      const isUploaded = Boolean(q.dataset);
      const name = q.dataset || 'nl2sql (default)';
      const cur = map.get(name) ?? { name, count: 0, isUploaded };
      cur.count += 1;
      map.set(name, cur);
    });
    return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 6);
  }, [periodStats.currentItems]);

  // Recent Activity Feed (latest 8 events across queries, CSV imports, SQL blocks, and saved prompts)
  const recentActivity = useMemo(() => {
    const events = [];

    allHistory.slice(0, 12).forEach((q) => {
      const outcome = classifyOutcome(q);
      events.push({
        id: `hist-${q.id}`,
        type: outcome === 'Blocked' ? 'blocked' : outcome === 'Failed' ? 'failed' : 'query',
        title: q.question,
        ref: q.dataset || 'nl2sql (default)',
        status: outcome === 'Blocked' ? 'blocked' : outcome === 'Failed' ? 'failed' : 'success',
        at: q.at || 0,
        route: '/history',
        linkLabel: 'History',
      });
    });

    datasets.forEach((d) => {
      if (d.uploadedAt) {
        events.push({
          id: `csv-${d.tableName}`,
          type: 'import',
          title: `Imported CSV dataset (${d.rowCount ?? 0} rows, ${d.columns?.length ?? 0} cols)`,
          ref: d.tableName,
          status: 'imported',
          at: d.uploadedAt,
          route: '/data-sources',
          linkLabel: 'Data Sources',
        });
      }
    });

    allValidations
      .filter((v) => v.outcome === 'blocked')
      .slice(0, 6)
      .forEach((v, idx) => {
        events.push({
          id: `val-${v.id || idx}-${v.at}`,
          type: 'blocked',
          title: v.question || 'SQL policy blocked statement',
          ref: v.detail || 'AST Guardrail',
          status: 'blocked',
          at: v.at || 0,
          route: '/security',
          linkLabel: 'Security',
        });
      });

    allSaved.slice(0, 6).forEach((s) => {
      if (s.savedAt || s.createdAt) {
        events.push({
          id: `save-${s.id}`,
          type: 'saved',
          title: `Saved query: ${s.question}`,
          ref: s.dataset || 'nl2sql (default)',
          status: 'saved',
          at: s.savedAt || s.createdAt,
          route: '/saved',
          linkLabel: 'Saved',
        });
      }
    });

    return events.sort((a, b) => (b.at ?? 0) - (a.at ?? 0)).slice(0, 8);
  }, [allHistory, datasets, allValidations, allSaved]);

  return (
    <div>
      {/* Header + Time Filter + Refresh + Timestamp */}
      <PageHeader
        icon={Activity}
        title="Dashboard"
        subtitle="Overview of your data, queries, and platform performance."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <Segmented
              value={range}
              options={RANGE_OPTIONS.map((r) => ({ value: r.value, label: r.label }))}
              onChange={setRange}
              ariaLabel="Dashboard time filter"
            />
            <button type="button" className={BTN} onClick={handleRefresh} disabled={busy}>
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Refresh
            </button>
            <span className="font-mono text-[11px] text-slate-500">
              Updated {new Date(lastUpdated).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          </div>
        }
      />

      {/* A. FOUR PRIMARY KPI CARDS */}
      <div className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={Database}
          label="Total datasets"
          value={totalQueryableTables}
          hint={`${builtInTables.length} built-in tables \u00b7 ${uploadedCsvCount} uploaded CSV`}
        />

        <StatCard
          icon={Terminal}
          label={`Total queries (${selectedRangeObj.label})`}
          value={periodStats.total}
          hint={
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <span>
                {periodStats.succeeded} passed \u00b7 {periodStats.failed} failed
              </span>
              {periodStats.deltaPct !== null && (
                <span
                  className={`inline-flex items-center font-semibold ${
                    periodStats.deltaPct >= 0 ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {periodStats.deltaPct >= 0 ? (
                    <ArrowUpRight className="h-3 w-3" />
                  ) : (
                    <ArrowDownRight className="h-3 w-3" />
                  )}
                  {Math.abs(periodStats.deltaPct)}% vs prior
                </span>
              )}
            </span>
          }
        />

        <StatCard
          icon={CheckCircle2}
          label="Query success rate"
          value={periodStats.successRate !== null ? `${periodStats.successRate}%` : '0%'}
          hint={
            periodStats.total > 0
              ? `${periodStats.succeeded} succeeded / ${periodStats.total} completed`
              : 'No queries in selected period'
          }
        />

        <StatCard
          icon={Clock}
          label="Avg execution time"
          value={formatExecDuration(periodStats.avgExecMs)}
          hint={
            periodStats.avgExecMs !== null
              ? 'recorded query execution duration'
              : 'no execution timings in period'
          }
        />
      </div>

      {/* B. QUERY ANALYTICS (TRENDS, STATUS DISTRIBUTION, MOST QUERIED DATASETS) */}
      <div className="mb-8">
        <SectionTitle aside={<Badge tone="emerald">{selectedRangeObj.label}</Badge>}>
          Query analytics
        </SectionTitle>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* 1. Query Execution Trends Line Chart */}
          <section className={`${CARD} lg:col-span-7`}>
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-white">Query Execution Trends</h3>
                <p className="text-xs text-slate-400">Successful vs failed query volume over time</p>
              </div>
              <Badge>{range === '24h' ? 'Hourly buckets' : 'Daily buckets'}</Badge>
            </div>

            {periodStats.total === 0 ? (
              <div className="flex h-60 items-center justify-center rounded-xl border border-dashed border-slate-800 text-xs text-slate-500">
                No query executions recorded in {selectedRangeObj.label.toLowerCase()}.
              </div>
            ) : (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trendData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} stroke="#334155" />
                    <YAxis allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 11 }} stroke="#334155" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '0.75rem',
                        fontSize: '12px',
                        color: '#f8fafc',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Line
                      type="monotone"
                      dataKey="Successful"
                      stroke="#10b981"
                      strokeWidth={2.5}
                      dot={{ r: 3, fill: '#10b981' }}
                      activeDot={{ r: 5 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="Failed"
                      stroke="#f43f5e"
                      strokeWidth={2}
                      dot={{ r: 3, fill: '#f43f5e' }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          {/* 2. Query Status Distribution Donut Chart */}
          <section className={`${CARD} lg:col-span-5`}>
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-white">Query Status Distribution</h3>
                <p className="text-xs text-slate-400">Successful, failed, and policy-blocked runs</p>
              </div>
              <Badge tone="cyan">{periodStats.total} runs</Badge>
            </div>

            {statusDistribution.length === 0 ? (
              <div className="flex h-60 items-center justify-center rounded-xl border border-dashed border-slate-800 text-xs text-slate-500">
                Run queries in the Analyzer to populate status distribution.
              </div>
            ) : (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={statusDistribution}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={80}
                      paddingAngle={3}
                    >
                      {statusDistribution.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '0.75rem',
                        fontSize: '12px',
                        color: '#f8fafc',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>
        </div>

        {/* 3. Most Queried Datasets Bar Chart + Interactive Navigation */}
        <section className={`${CARD} mt-6`}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">Most Queried Datasets</h3>
              <p className="text-xs text-slate-400">Ranked by actual query volume &mdash; click any dataset to inspect it</p>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" className={BTN} onClick={() => navigate('/data-sources')}>
                Data Sources
              </button>
              <button type="button" className={BTN} onClick={() => navigate('/schema')}>
                Schema Explorer
              </button>
            </div>
          </div>

          {topDatasets.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              No dataset query activity recorded in {selectedRangeObj.label.toLowerCase()}.
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="h-52 lg:col-span-7">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={topDatasets} layout="vertical" margin={{ top: 4, right: 20, left: 10, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 11 }} stroke="#334155" />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={135}
                      tick={{ fill: '#e2e8f0', fontSize: 11, fontFamily: 'monospace' }}
                      stroke="#334155"
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '0.75rem',
                        fontSize: '12px',
                        color: '#f8fafc',
                      }}
                    />
                    <Bar
                      dataKey="count"
                      name="Queries"
                      fill="#10b981"
                      radius={[0, 6, 6, 0]}
                      cursor="pointer"
                      onClick={(entry) => navigate(entry?.isUploaded ? '/data-sources' : '/schema')}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="flex flex-col justify-center space-y-2 lg:col-span-5">
                {topDatasets.map((ds) => (
                  <button
                    key={ds.name}
                    type="button"
                    onClick={() => navigate(ds.isUploaded ? '/data-sources' : '/schema')}
                    className="flex items-center justify-between rounded-xl border border-slate-800/80 bg-slate-950/50 px-3.5 py-2 text-left transition hover:border-emerald-500/40 hover:bg-slate-800/60"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {ds.isUploaded ? (
                        <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      ) : (
                        <Database className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                      )}
                      <span className="truncate font-mono text-xs text-slate-200">{ds.name}</span>
                    </div>
                    <Badge tone="emerald">{ds.count} queries</Badge>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* C. PERFORMANCE ANALYTICS (REDIS CACHE + SQL SELF-HEALING) */}
      <div className="mb-8">
        <SectionTitle aside={<Badge tone="cyan">Measured Runtime Telemetry</Badge>}>
          Performance analytics
        </SectionTitle>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <StatCard
            icon={Zap}
            label="Redis cache hits"
            value={periodStats.cacheHits}
            hint="served directly from cache"
          />
          <StatCard
            icon={Layers}
            label="Redis cache misses"
            value={periodStats.cacheMisses}
            hint="evaluated via LLM + PG"
          />
          <StatCard
            icon={Activity}
            label="Cache hit rate"
            value={periodStats.cacheHitRate !== null ? `${periodStats.cacheHitRate}%` : '\u2014'}
            hint={`${periodStats.cacheHits + periodStats.cacheMisses} cacheable runs`}
          />
          <StatCard
            icon={Clock}
            label="Avg execution time"
            value={formatExecDuration(periodStats.avgExecMs)}
            hint="database query duration"
          />
          <StatCard
            icon={Wrench}
            label="SQL repair attempts"
            value={periodStats.hasRepairInstrumentation ? periodStats.repairAttempts : 'Not tracked'}
            hint={
              periodStats.hasRepairInstrumentation
                ? 'auto-healed syntax/schema retries'
                : 'missing repairAttempts field in API'
            }
          />
          <StatCard
            icon={CheckCircle2}
            label="SQL repair success"
            value={
              periodStats.hasRepairInstrumentation && periodStats.repairSuccessRate !== null
                ? `${periodStats.repairSuccessRate}%`
                : 'Not tracked'
            }
            hint={
              periodStats.hasRepairInstrumentation
                ? 'recovered on retry'
                : 'expose repair metadata in backend'
            }
          />
        </div>

        {!periodStats.hasRepairInstrumentation && (
          <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-slate-800/80 bg-slate-900/50 px-4 py-2.5 text-xs text-slate-400">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
            <span>
              <strong className="text-slate-200">Instrumentation note:</strong> Redis cache hits/misses and execution duration are measured live from{' '}
              <code className="font-mono text-emerald-300">cacheHit</code> and <code className="font-mono text-emerald-300">executionTimeMs</code>. To populate SQL repair counters without estimation, return{' '}
              <code className="font-mono text-cyan-300">repairAttempts</code> (integer) from <code className="font-mono text-slate-300">POST /api/v1/analytics/query</code>.
            </span>
          </div>
        )}
      </div>

      {/* D. RECENT ACTIVITY & QUICK ACTIONS */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Recent Activity Feed (Latest 8 events) */}
        <section className={`${CARD} lg:col-span-8`}>
          <SectionTitle aside={<Badge>{recentActivity.length} recent events</Badge>}>
            Recent activity
          </SectionTitle>

          {recentActivity.length === 0 ? (
            <EmptyPanel icon={History} title="No workspace activity yet">
              Run a natural-language query or import a CSV dataset to populate the activity feed.
            </EmptyPanel>
          ) : (
            <ul className="divide-y divide-slate-800/80">
              {recentActivity.map((ev) => (
                <li key={ev.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <div className="mt-0.5 shrink-0">
                      {ev.status === 'success' && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
                      {ev.status === 'failed' && <AlertTriangle className="h-4 w-4 text-amber-400" />}
                      {ev.status === 'blocked' && <ShieldAlert className="h-4 w-4 text-rose-400" />}
                      {ev.status === 'imported' && <UploadCloud className="h-4 w-4 text-cyan-400" />}
                      {ev.status === 'saved' && <Bookmark className="h-4 w-4 text-emerald-300" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium text-slate-100">{ev.title}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-400">
                        <Badge
                          tone={
                            ev.status === 'success' || ev.status === 'imported' || ev.status === 'saved'
                              ? 'emerald'
                              : ev.status === 'blocked'
                              ? 'rose'
                              : 'amber'
                          }
                        >
                          {ev.status}
                        </Badge>
                        <span className="truncate">{ev.ref}</span>
                        <span>&middot;</span>
                        <span className="text-slate-500">{timeAgo(ev.at)}</span>
                      </div>
                    </div>
                  </div>

                  <button type="button" className={BTN} onClick={() => navigate(ev.route)}>
                    {ev.linkLabel}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Quick Actions (4 route shortcuts) */}
        <section className={`${CARD} flex flex-col justify-between lg:col-span-4`}>
          <div>
            <SectionTitle>Quick actions</SectionTitle>
            <p className="mb-4 text-xs text-slate-400">
              Jump directly to core workspace tools.
            </p>

            <div className="grid gap-2.5">
              <button
                type="button"
                className={`${BTN_PRIMARY} w-full !justify-start !px-4 !py-3`}
                onClick={() => navigate('/query')}
              >
                <Terminal className="h-4 w-4" />
                <span>New Query</span>
              </button>

              <button
                type="button"
                className={`${BTN} w-full !justify-start !px-4 !py-3`}
                onClick={() => navigate('/data-sources')}
              >
                <UploadCloud className="h-4 w-4 text-emerald-400" />
                <span>Upload CSV</span>
              </button>

              <button
                type="button"
                className={`${BTN} w-full !justify-start !px-4 !py-3`}
                onClick={() => navigate('/schema')}
              >
                <Network className="h-4 w-4 text-cyan-400" />
                <span>Explore Schema</span>
              </button>

              <button
                type="button"
                className={`${BTN} w-full !justify-start !px-4 !py-3`}
                onClick={() => navigate('/history')}
              >
                <History className="h-4 w-4 text-emerald-400" />
                <span>View Query History</span>
              </button>
            </div>
          </div>

          <div className="mt-5 rounded-xl border border-slate-800/80 bg-slate-950/50 p-3 font-mono text-[11px] text-slate-400">
            Active target:{' '}
            <span className="text-emerald-300">{activeName ? activeName : 'nl2sql (default)'}</span>
          </div>
        </section>
      </div>
    </div>
  );
}