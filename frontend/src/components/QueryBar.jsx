import { useEffect, useRef, useState } from 'react';
import { CornerDownLeft, Loader2, Search, Sparkles } from 'lucide-react';
import { SAMPLE_PROMPTS } from '../data/samples.js';

const STAGES = [
  'Generating SQL with the language model\u2026',
  'Validating the query with the AST guardrail\u2026',
  'Running it through the read-only database role\u2026',
];

function useStage(active) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!active) {
      setI(0);
      return undefined;
    }
    const id = setInterval(() => setI((n) => Math.min(n + 1, STAGES.length - 1)), 1600);
    return () => clearInterval(id);
  }, [active]);
  return STAGES[i];
}

export default function QueryBar({ value, onChange, onSubmit, onPick, loading }) {
  const inputRef = useRef(null);
  const stage = useStage(loading);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const submit = (e) => {
    e.preventDefault();
    if (!loading) onSubmit(value);
  };

  return (
    <section className="pt-10 sm:pt-14">
      <div className="mx-auto max-w-3xl text-center">
        <h1 className="bg-gradient-to-b from-white to-slate-400 bg-clip-text text-3xl font-semibold tracking-tight text-transparent sm:text-4xl">
          Talk to your database
        </h1>
        <p className="mt-3 text-sm text-slate-400 sm:text-base">
          Plain English in, verified SQL and interactive charts out.
        </p>
      </div>

      <form onSubmit={submit} className="mx-auto mt-7 max-w-3xl">
        <div className="group relative rounded-2xl bg-gradient-to-r from-cyan-400/40 via-indigo-500/40 to-violet-500/40 p-px shadow-[0_0_50px_-18px_rgba(34,211,238,0.55)] transition focus-within:from-cyan-300/80 focus-within:via-indigo-400/80 focus-within:to-violet-400/80">
          <div className="flex items-center gap-3 rounded-[15px] bg-[#0b1120] px-4 py-3">
            {loading ? (
              <Loader2 className="h-5 w-5 shrink-0 animate-spin text-cyan-300" />
            ) : (
              <Search className="h-5 w-5 shrink-0 text-slate-400" />
            )}
            <input
              ref={inputRef}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              maxLength={500}
              disabled={loading}
              placeholder="e.g. Monthly revenue by product category"
              aria-label="Ask a question about your data"
              className="min-w-0 flex-1 bg-transparent text-base text-white placeholder:text-slate-500 focus:outline-none disabled:opacity-70"
              autoComplete="off"
              spellCheck={false}
            />
            <kbd className="hidden items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 font-mono text-[11px] text-slate-400 sm:inline-flex">
              Ctrl K
            </kbd>
            <button type="submit" className="btn-primary shrink-0" disabled={loading || !value.trim()}>
              {loading ? 'Analyzing' : 'Analyze'}
              {!loading && <CornerDownLeft className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="mt-2 h-5 text-center font-mono text-xs text-cyan-200/80" aria-live="polite">
          {loading ? stage : ''}
        </div>
      </form>

      <div className="mx-auto mt-3 flex max-w-4xl flex-wrap justify-center gap-2">
        {SAMPLE_PROMPTS.map(({ text, icon: Icon }) => (
          <button
            key={text}
            type="button"
            disabled={loading}
            onClick={() => onPick(text)}
            className="group flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 text-sm text-slate-300 transition hover:border-cyan-400/40 hover:bg-cyan-400/[0.07] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Icon className="h-3.5 w-3.5 text-cyan-300/80 transition group-hover:text-cyan-200" />
            {text}
          </button>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-center gap-1.5 text-xs text-slate-500">
        <Sparkles className="h-3 w-3" />
        Press Enter to run &middot; Ctrl K to focus the command bar
      </div>
    </section>
  );
}