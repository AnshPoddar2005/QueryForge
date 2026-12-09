import { useMemo } from 'react';
import {
  Area,
  AreaChart,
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
import { buildChartModel, buildPieModel, formatValue, humanize, isCurrencyKey, summarize } from '../lib/format.js';
import { colorAt, gradientId } from '../lib/theme.js';

const AXIS = { fill: '#8b97ad', fontSize: 12 };
const GRID = 'rgba(148,163,184,0.12)';
const HEIGHT = 360;

function ChartTooltip({ active, payload, label, currency, colors, total }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-[160px] rounded-xl border border-white/10 bg-[#0d1424]/95 px-3.5 py-2.5 shadow-2xl backdrop-blur-md">
      {label != null && label !== '' && <div className="eyebrow mb-1.5 !text-[10px]">{label}</div>}
      {payload.map((p, i) => (
        <div key={`${p.name}-${i}`} className="flex items-center gap-2 text-sm">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: colors?.[p.name] ?? p.color }} />
          <span className="truncate text-slate-300">{p.name}</span>
          <span className="ml-auto pl-4 font-mono font-medium text-white">
            {formatValue(p.value, currency)}
            {total ? <span className="ml-1.5 text-slate-400">({((p.value / total) * 100).toFixed(1)}%)</span> : null}
          </span>
        </div>
      ))}
    </div>
  );
}

export function KpiHero({ data }) {
  const metric = useMemo(() => summarize(data), [data]);
  if (!metric) return null;
  return (
    <div className="grid min-h-[300px] place-items-center rounded-xl border border-white/[0.06] bg-gradient-to-br from-cyan-400/[0.07] via-transparent to-indigo-500/[0.08] p-8 text-center">
      <div>
        <div className="eyebrow">{metric.label}</div>
        <div className="mt-4 bg-gradient-to-r from-cyan-300 via-sky-300 to-indigo-300 bg-clip-text font-mono text-5xl font-semibold tracking-tight text-transparent sm:text-7xl">
          {formatValue(metric.value, metric.currency)}
        </div>
        <div className="mt-4 text-sm text-slate-400">computed from {data.rows.length.toLocaleString('en-US')} row{data.rows.length === 1 ? '' : 's'}</div>
      </div>
    </div>
  );
}

export default function ChartRenderer({ data, view }) {
  const model = useMemo(() => buildChartModel(data), [data]);
  const pie = useMemo(() => buildPieModel(data), [data]);

  const currency = isCurrencyKey(model.yKey);
  const seriesName = (s) => (model.pivoted ? s : humanize(s));
  const colors = useMemo(() => {
    const map = {};
    if (view === 'pie') pie.forEach((p, i) => (map[p.name] = colorAt(i)));
    else model.series.forEach((s, i) => (map[model.pivoted ? s : humanize(s)] = colorAt(i)));
    return map;
  }, [view, pie, model]);

  const many = model.data.length > 8;
  const xProps = {
    dataKey: (row) => row[model.xKey],
    tick: AXIS,
    tickLine: false,
    axisLine: { stroke: 'rgba(148,163,184,0.18)' },
    interval: 'preserveStartEnd',
    minTickGap: 12,
    tickFormatter: (v) => (String(v).length > 14 ? `${String(v).slice(0, 13)}\u2026` : v),
    ...(many ? { angle: -30, textAnchor: 'end', height: 62 } : {}),
  };
  const yProps = {
    tick: AXIS,
    tickLine: false,
    axisLine: false,
    width: 64,
    tickFormatter: (v) => formatValue(v, currency, true),
  };
  const margin = { top: 8, right: 12, left: 0, bottom: 0 };
  const tooltip = <ChartTooltip currency={currency} colors={colors} />;
  const legend =
    model.series.length > 1 ? (
      <Legend
        verticalAlign="top"
        align="right"
        iconType="circle"
        iconSize={8}
        wrapperStyle={{ paddingBottom: 12, fontSize: 12 }}
        formatter={(v) => <span style={{ color: '#cbd5e1' }}>{v}</span>}
      />
    ) : null;

  if (view === 'pie') {
    const total = pie.reduce((a, s) => a + s.value, 0);
    return (
      <div className="flex flex-col items-center gap-6 md:flex-row">
        <div className="relative h-[340px] w-full md:w-1/2">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={pie}
                dataKey="value"
                nameKey="name"
                innerRadius="62%"
                outerRadius="92%"
                paddingAngle={2}
                stroke="#090D16"
                strokeWidth={3}
              >
                {pie.map((s, i) => (
                  <Cell key={s.name} fill={colorAt(i)} />
                ))}
              </Pie>
              <Tooltip content={<ChartTooltip currency={currency} colors={colors} total={total} />} />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <div className="text-center">
              <div className="eyebrow !text-[10px]">Total</div>
              <div className="font-mono text-2xl font-semibold text-white">{formatValue(total, currency, true)}</div>
            </div>
          </div>
        </div>
        <ul className="max-h-[340px] w-full space-y-2 overflow-auto md:w-1/2">
          {pie.map((s, i) => (
            <li key={s.name} className="flex items-center gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-sm">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: colorAt(i) }} />
              <span className="truncate text-slate-200">{s.name}</span>
              <span className="ml-auto font-mono text-slate-100">{formatValue(s.value, currency)}</span>
              <span className="w-14 text-right font-mono text-xs text-slate-400">{((s.value / total) * 100).toFixed(1)}%</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const defs = (
    <defs>
      {model.series.map((s, i) => {
        const top = colorAt(i);
        const bottom = !model.pivoted && model.series.length === 1 ? '#6366f1' : top;
        return (
          <g key={s}>
            <linearGradient id={gradientId('bar', i)} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={top} stopOpacity={0.95} />
              <stop offset="100%" stopColor={bottom} stopOpacity={0.5} />
            </linearGradient>
            <linearGradient id={gradientId('area', i)} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={top} stopOpacity={0.45} />
              <stop offset="100%" stopColor={top} stopOpacity={0} />
            </linearGradient>
          </g>
        );
      })}
    </defs>
  );

  return (
    <div style={{ height: HEIGHT }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        {view === 'line' ? (
          <LineChart data={model.data} margin={margin}>
            <CartesianGrid stroke={GRID} strokeDasharray="3 3" vertical={false} />
            <XAxis {...xProps} />
            <YAxis {...yProps} />
            <Tooltip content={tooltip} cursor={{ stroke: 'rgba(148,163,184,0.3)' }} />
            {legend}
            {model.series.map((s, i) => (
              <Line
                key={s}
                type="monotone"
                dataKey={(row) => row[s]}
                name={seriesName(s)}
                stroke={colorAt(i)}
                strokeWidth={2.5}
                dot={{ r: 3, strokeWidth: 0, fill: colorAt(i) }}
                activeDot={{ r: 6, strokeWidth: 0 }}
              />
            ))}
          </LineChart>
        ) : view === 'area' ? (
          <AreaChart data={model.data} margin={margin}>
            {defs}
            <CartesianGrid stroke={GRID} strokeDasharray="3 3" vertical={false} />
            <XAxis {...xProps} />
            <YAxis {...yProps} />
            <Tooltip content={tooltip} cursor={{ stroke: 'rgba(148,163,184,0.3)' }} />
            {legend}
            {model.series.map((s, i) => (
              <Area
                key={s}
                type="monotone"
                dataKey={(row) => row[s]}
                name={seriesName(s)}
                stroke={colorAt(i)}
                strokeWidth={2.5}
                fill={`url(#${gradientId('area', i)})`}
                stackId={model.pivoted ? 'stack' : undefined}
              />
            ))}
          </AreaChart>
        ) : (
          <BarChart data={model.data} margin={margin}>
            {defs}
            <CartesianGrid stroke={GRID} strokeDasharray="3 3" vertical={false} />
            <XAxis {...xProps} />
            <YAxis {...yProps} />
            <Tooltip content={tooltip} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
            {legend}
            {model.series.map((s, i) => (
              <Bar
                key={s}
                dataKey={(row) => row[s]}
                name={seriesName(s)}
                fill={`url(#${gradientId('bar', i)})`}
                stackId={model.pivoted ? 'stack' : undefined}
                radius={model.pivoted ? [0, 0, 0, 0] : [6, 6, 0, 0]}
                maxBarSize={56}
              />
            ))}
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}