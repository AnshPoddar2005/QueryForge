import { useMemo } from 'react';
import { Activity, ArrowRight, Bookmark, Database, Gauge, History, Layers, Network, RotateCcw, ShieldCheck, Terminal, Zap } from 'lucide-react';
import CsvUploadButton from '../components/CsvUploadButton.jsx';
import { SAMPLE_PROMPTS } from '../data/samples.js';
import { timeAgo } from '../lib/format.js';
import { useRouter } from '../shell/router.jsx';
import { BTN, BTN_PRIMARY, Badge, CARD, EmptyPanel, PageHeader, SectionTitle, StatCard } from '../shell/ui.jsx';

const DASH = '\u2014';

export default function DashboardPage({ history, datasets, activeDataset, schema, saved, loading, onLaunch, onUploaded, onUseDataset }) {
  const { navigate } = useRouter();
  const items = history.items;

  const stats = useMemo(() => {
    const msValues = items.map((i) => i.ms).filter((n) => Number.isFinite(n));
    const avgMs = msValues.length ? Math.round(msValues.reduce((a, b) => a + b, 0) / msValues.length) : null;
    const cached = items.filter((i) => i.cacheHit).length;
    const hitRate = items.length ? Math.round((cached / items.length) * 100) : null;
    return { avgMs, hitRate, cached };
  }, [items]);

  const businessTables = schema.tables.filter((t) => !t.uploaded);
  const businessColumns = businessTables.reduce((sum, t) => sum + t.columns.length, 0);

  return (
    <div>
      <PageHeader
        icon={Activity}
        title="Dashboard"
        subtitle="Overview of your workspace, datasets and recent activity."
        actions={
          <button type="button" className={BTN_PRIMARY} onClick={() => navigate('/query')}>
            <Terminal className="h-4 w-4" />
            Ask a question
          </button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard icon={Terminal} label="Queries run" value={items.length} hint="saved in this browser (last 15)" />
        <StatCard
          icon={Gauge}
          label="Average latency"
          value={stats.avgMs === null ? DASH : `${stats.avgMs.toLocaleString('en-US')} ms`}
          hint="across recent queries"
        />
        <StatCard
          icon={Zap}
          label="Cache hit rate"
          value={stats.hitRate === null ? DASH : `${stats.hitRate}%`}
          hint={`${stats.cached} of ${items.length} served from Redis`}
        />
        <StatCard
          icon={Network}
          label="Tables available"
          value={schema.status === 'ready' || schema.status === 'refreshing' ? schema.tables.length : DASH}
          hint={`${businessTables.length} built-in, ${schema.tables.length - businessTables.length} uploaded`}
        />
        <StatCard icon={Database} label="Datasets" value={1 + datasets.length} hint="1 built-in + uploaded CSVs" />
        <StatCard icon={Bookmark} label="Saved queries" value={saved.items.length} hint="bookmarked prompts" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <section className={`${CARD} lg:col-span-3`}>
          <SectionTitle aside={<Badge tone={activeDataset ? 'emerald' : 'slate'}>{activeDataset ? 'CSV dataset' : 'built-in'}</Badge>}>
            Active dataset
          </SectionTitle>
          {activeDataset ? (
            <div>
              <div className="truncate font-mono text-sm text-emerald-300">{activeDataset.tableName}</div>
              <div className="mt-1 text-xs text-slate-400">
                {activeDataset.rowCount != null ? `${activeDataset.rowCount} rows \u00b7 ` : ''}
                {activeDataset.columns.length} columns
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {activeDataset.columns.slice(0, 10).map((c) => (
                  <Badge key={c.name}>{c.name}</Badge>
                ))}
                {activeDataset.columns.length > 10 && <Badge>+{activeDataset.columns.length - 10} more</Badge>}
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className={BTN_PRIMARY} onClick={() => navigate('/query')}>
                  Open in Analyzer
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button type="button" className={BTN} onClick={() => onUseDataset(null)}>
                  Use default dataset
                </button>
              </div>
            </div>
          ) : (
            <div>
              <div className="text-sm font-medium text-slate-200">PostgreSQL &middot; nl2sql (read-only)</div>
              <div className="mt-1 text-xs text-slate-400">
                {businessTables.length} tables &middot; {businessColumns} columns
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {businessTables.map((t) => (
                  <Badge key={t.name} tone="cyan">
                    {t.name}
                  </Badge>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className={BTN_PRIMARY} onClick={() => navigate('/query')}>
                  Open in Analyzer
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button type="button" className={BTN} onClick={() => navigate('/data-sources')}>
                  Manage data sources
                </button>
              </div>
            </div>
          )}
        </section>

        <section className={`${CARD} lg:col-span-2`}>
          <SectionTitle>Quick launch</SectionTitle>
          <div className="flex flex-wrap items-start gap-2">
            <CsvUploadButton onUploaded={onUploaded} disabled={loading} />
            <button type="button" className={BTN} onClick={() => navigate('/schema')}>
              <Layers className="h-3.5 w-3.5" />
              Browse schema
            </button>
            <button type="button" className={BTN} onClick={() => navigate('/security')}>
              <ShieldCheck className="h-3.5 w-3.5" />
              Security center
            </button>
          </div>
          <div className="mt-4 text-xs text-slate-500">Run a sample question on the default dataset:</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {SAMPLE_PROMPTS.slice(0, 4).map(({ text, icon: Icon }) => (
              <button
                key={text}
                type="button"
                disabled={loading}
                onClick={() => onLaunch(text, null)}
                className="group inline-flex max-w-full items-center gap-2 rounded-full border border-slate-700/80 bg-slate-900/80 px-3 py-1 text-xs text-slate-300 transition-all duration-150 hover:border-emerald-500/50 hover:bg-slate-800/90 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Icon className="h-3.5 w-3.5 shrink-0 text-emerald-400/80" />
                <span className="truncate">{text}</span>
              </button>
            ))}
          </div>
        </section>
      </div>

      <section className="mt-6">
        <SectionTitle
          aside={
            items.length > 0 ? (
              <button type="button" className={BTN} onClick={() => navigate('/history')}>
                View all
              </button>
            ) : null
          }
        >
          Recent queries
        </SectionTitle>
        {items.length === 0 ? (
          <EmptyPanel
            icon={History}
            title="No queries yet"
            action={
              <button type="button" className={BTN_PRIMARY} onClick={() => navigate('/query')}>
                Ask your first question
              </button>
            }
          >
            Questions you run will show up here for one-click re-run.
          </EmptyPanel>
        ) : (
          <ul className="space-y-2">
            {items.slice(0, 5).map((q) => (
              <li key={q.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-800/80 bg-slate-900/60 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-slate-100">{q.question}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-slate-500">
                    <span>{q.chartType}</span>
                    <span>{q.rows} rows</span>
                    <span>{q.ms?.toLocaleString('en-US')} ms</span>
                    {q.cacheHit && <span className="text-emerald-300">cached</span>}
                    <span>{q.dataset ? q.dataset : 'default dataset'}</span>
                    <span>{timeAgo(q.at)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  className={BTN}
                  disabled={loading || (q.dataset && !datasets.some((d) => d.tableName === q.dataset))}
                  onClick={() => onLaunch(q.question, q.dataset ?? null)}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Re-run
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
