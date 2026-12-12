import { useMemo, useState } from 'react';
import { AreaChart as AreaIcon, BarChart3, Download, Gauge, LineChart as LineIcon, PieChart as PieIcon, Table2 } from 'lucide-react';
import ChartRenderer, { KpiHero } from './ChartRenderer.jsx';
import DataTable from './DataTable.jsx';
import { downloadCsv, resolveAxes, slugify } from '../lib/format.js';

const AUTO_VIEW = { BAR: 'bar', LINE: 'line', PIE: 'pie', KPI_CARD: 'kpi', TABLE: 'table' };

const VIEWS = [
  { id: 'bar', label: 'Bar', icon: BarChart3 },
  { id: 'line', label: 'Line', icon: LineIcon },
  { id: 'area', label: 'Area', icon: AreaIcon },
  { id: 'pie', label: 'Pie', icon: PieIcon },
  { id: 'table', label: 'Table', icon: Table2 },
];

export default function VisualizationCard({ data }) {
  const displayQuestion = typeof data.question === 'string' ? data.question.replace(/^(?:\[\[dataset:[^\]]+\]\]\s*|Answer using ONLY[\s\S]*?(?:Question:|User question:|\n\n)\s*)+/i, '') : data.question;
  const { numeric } = useMemo(() => resolveAxes(data), [data]);
  const hasRows = data.rows.length > 0;
  const chartable = hasRows && numeric.length > 0;

  const initial = !chartable ? 'table' : AUTO_VIEW[data.chartType] ?? 'bar';
  const [view, setView] = useState(initial);

  const views = data.chartType === 'KPI_CARD' && chartable ? [{ id: 'kpi', label: 'KPI', icon: Gauge }, ...VIEWS] : VIEWS;

  return (
    <section className="glass animate-fade-up p-4 sm:p-6" style={{ animationDelay: '60ms' }}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="eyebrow">Visualization</div>
          <h2 className="mt-1 truncate text-lg font-semibold tracking-tight text-white" title={displayQuestion}>
            {displayQuestion}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            AI suggested <span className="font-mono text-slate-400">{data.chartType}</span>
            {chartable ? ' \u00b7 switch views any time' : ' \u00b7 no numeric column to chart'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div role="tablist" aria-label="Chart type" className="flex rounded-xl border border-white/10 bg-white/[0.03] p-1">
            {views.map(({ id, label, icon: Icon }) => {
              const disabled = id !== 'table' && !chartable;
              const active = view === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  disabled={disabled}
                  onClick={() => setView(id)}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 disabled:cursor-not-allowed disabled:opacity-35 ${
                    active
                      ? 'bg-gradient-to-r from-cyan-400/20 to-indigo-500/25 text-white shadow-inner'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{label}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className="btn"
            disabled={!hasRows}
            onClick={() => downloadCsv(data.rows, slugify(displayQuestion))}
          >
            <Download className="h-4 w-4" />
            <span className="hidden sm:inline">Download CSV</span>
            <span className="sm:hidden">CSV</span>
          </button>
        </div>
      </div>

      <div className="mt-5">
        {!hasRows ? (
          <div className="grid min-h-[260px] place-items-center rounded-xl border border-dashed border-white/10 text-center">
            <div className="max-w-sm px-6">
              <div className="text-base font-medium text-slate-200">The query returned no rows</div>
              <p className="mt-1.5 text-sm text-slate-500">
                The SQL ran successfully but matched nothing. Try widening the time range or removing a filter.
              </p>
            </div>
          </div>
        ) : view === 'table' ? (
          <DataTable rows={data.rows} />
        ) : view === 'kpi' ? (
          <KpiHero data={data} />
        ) : (
          <ChartRenderer data={data} view={view} />
        )}
      </div>
    </section>
  );
}