import { useEffect, useMemo, useState } from 'react';
import { Columns3, Rows3, Sigma, Sparkles, Timer, Zap } from 'lucide-react';
import { formatValue, summarize } from '../lib/format.js';

function useCountUp(target, duration = 700) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!Number.isFinite(target) || reduced) {
      setValue(target);
      return undefined;
    }
    let raf;
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration);
      setValue(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return value;
}

function AnimatedValue({ value, format }) {
  const v = useCountUp(value);
  return <>{format(v)}</>;
}

function Card({ icon: Icon, label, children, sub, className = '' }) {
  return (
    <div className={`glass relative overflow-hidden p-4 sm:p-5 ${className}`}>
      <div className="flex items-center justify-between">
        <span className="eyebrow">{label}</span>
        <Icon className="h-4 w-4 text-slate-500" />
      </div>
      <div className="mt-3 truncate font-mono text-2xl font-semibold tracking-tight text-white sm:text-[28px]">
        {children}
      </div>
      {sub && <div className="mt-1.5 truncate text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export default function KpiStrip({ data }) {
  const metric = useMemo(() => summarize(data), [data]);
  const cols = data.rows.length ? Object.keys(data.rows[0]).length : 0;

  return (
    <div className="grid grid-cols-2 gap-3 animate-fade-up lg:grid-cols-4">
      <Card icon={Rows3} label="Total rows" sub={`${cols} column${cols === 1 ? '' : 's'}`}>
        <AnimatedValue value={data.rows.length} format={(v) => Math.round(v).toLocaleString('en-US')} />
      </Card>

      {metric ? (
        <Card icon={Sigma} label={metric.label} sub={metric.aggregate === 'avg' ? 'mean across rows' : metric.aggregate === 'sum' ? 'sum across rows' : 'single value'}>
          <AnimatedValue value={metric.value} format={(v) => formatValue(v, metric.currency)} />
        </Card>
      ) : (
        <Card icon={Columns3} label="Columns" sub="no numeric metric in result">
          {cols}
        </Card>
      )}

      <Card icon={Timer} label="Execution time" sub={data.cacheHit ? 'LLM round-trip skipped' : 'LLM + guardrail + query'}>
        <AnimatedValue value={data.executionTimeMs} format={(v) => `${Math.round(v).toLocaleString('en-US')} ms`} />
      </Card>

      <div className="glass relative flex flex-col justify-between overflow-hidden p-4 sm:p-5">
        <span className="eyebrow">Data source</span>
        {data.cacheHit ? (
          <div className="mt-3 inline-flex w-fit animate-glow-cyan items-center gap-2 rounded-full bg-emerald-400/10 px-3.5 py-2 font-mono text-xs font-semibold tracking-wider text-emerald-200">
            <Zap className="h-4 w-4" />
            REDIS CACHE HIT
          </div>
        ) : (
          <div className="mt-3 inline-flex w-fit animate-glow-indigo items-center gap-2 rounded-full bg-indigo-400/10 px-3.5 py-2 font-mono text-xs font-semibold tracking-wider text-indigo-200">
            <Sparkles className="h-4 w-4" />
            LIVE LLM + SQL
          </div>
        )}
        <div className="mt-1.5 truncate text-xs text-slate-500">
          {data.cacheHit ? 'verified SQL served from Redis' : 'freshly generated and validated'}
        </div>
      </div>
    </div>
  );
}