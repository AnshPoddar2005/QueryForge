import { useMemo, useState } from 'react';
import { Brain, Check, ChevronDown, Code2, Copy, Database, ShieldCheck } from 'lucide-react';
import { formatSql, highlightLine } from '../lib/sql.js';

function SqlBlock({ sql }) {
  const lines = useMemo(() => formatSql(sql).split('\n'), [sql]);
  return (
    <pre className="max-h-[360px] overflow-auto rounded-xl border border-white/[0.07] bg-[#070b14] py-3 font-mono text-[13px] leading-6">
      {lines.map((line, i) => (
        <div key={i} className="flex">
          <span className="w-10 shrink-0 select-none pr-3 text-right text-slate-600">{i + 1}</span>
          <code className="whitespace-pre pr-4">
            {highlightLine(line).map((t, j) => (
              <span key={j} className={t.cls}>
                {t.text}
              </span>
            ))}
          </code>
        </div>
      ))}
    </pre>
  );
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

export default function SqlDrawer({ data }) {
  const [open, setOpen] = useState(true);
  const [copied, setCopied] = useState(false);
  const formatted = useMemo(() => formatSql(data.sql), [data.sql]);

  const onCopy = async () => {
    if (await copyText(formatted)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <section className="glass animate-fade-up overflow-hidden" style={{ animationDelay: '120ms' }}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-4 py-4 text-left transition hover:bg-white/[0.02] focus:outline-none focus-visible:bg-white/[0.04] sm:px-6"
      >
        <Code2 className="h-4 w-4 text-cyan-300" />
        <div>
          <div className="text-sm font-semibold text-white">SQL &amp; AI reasoning</div>
          <div className="text-xs text-slate-500">Exactly what ran against PostgreSQL, and why</div>
        </div>
        <ChevronDown className={`ml-auto h-4 w-4 text-slate-400 transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
      </button>

      <div className={`grid transition-[grid-template-rows] duration-300 ease-out ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
        <div className="overflow-hidden">
          <div className="grid gap-4 border-t border-white/[0.06] p-4 sm:p-6 lg:grid-cols-5">
            <div className="lg:col-span-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="eyebrow">Generated SQL</span>
                <button type="button" className="btn !px-3 !py-1.5 text-xs" onClick={onCopy}>
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy SQL'}
                </button>
              </div>
              <SqlBlock sql={data.sql} />
            </div>

            <div className="space-y-3 lg:col-span-2">
              <div className="rounded-xl border border-white/[0.07] bg-gradient-to-br from-indigo-500/[0.08] to-transparent p-4">
                <div className="mb-2 flex items-center gap-2">
                  <Brain className="h-4 w-4 text-indigo-300" />
                  <span className="eyebrow !text-indigo-200/80">What this query does</span>
                </div>
                <p className="text-sm leading-relaxed text-slate-200">
                  {data.explanation || 'The model did not provide an explanation for this query.'}
                </p>
              </div>

              <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
                <div className="mb-2 flex items-center gap-2">
                  <Database className="h-4 w-4 text-cyan-300" />
                  <span className="eyebrow">Chart mapping</span>
                </div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 font-mono text-xs">
                  <dt className="text-slate-500">type</dt>
                  <dd className="text-slate-200">{data.chartType}</dd>
                  <dt className="text-slate-500">x axis</dt>
                  <dd className="text-slate-200">{data.xAxisKey ?? '\u2014'}</dd>
                  <dt className="text-slate-500">y axis</dt>
                  <dd className="text-slate-200">{data.yAxisKey ?? '\u2014'}</dd>
                  <dt className="text-slate-500">query id</dt>
                  <dd className="truncate text-slate-400" title={data.queryId}>{data.queryId}</dd>
                </dl>
              </div>

              <div className="flex flex-wrap gap-2">
                {['AST-validated', 'SELECT only', 'Read-only role', 'LIMIT 500'].map((t) => (
                  <span key={t} className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/[0.06] px-2.5 py-1 font-mono text-[11px] text-emerald-200">
                    <ShieldCheck className="h-3 w-3" />
                    {t}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}