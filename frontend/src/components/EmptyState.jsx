import { DatabaseZap, ShieldCheck, Zap } from 'lucide-react';

const TILES = [
  {
    icon: ShieldCheck,
    title: 'Guarded by design',
    body: 'Every generated query is parsed into an AST and must be a single SELECT on approved tables.',
  },
  {
    icon: DatabaseZap,
    title: 'Self-healing SQL',
    body: 'If PostgreSQL rejects a query, the error is fed back to the model for an automatic fix.',
  },
  {
    icon: Zap,
    title: 'Redis-cached',
    body: 'Repeat questions skip the LLM entirely and answer from verified SQL in milliseconds.',
  },
];

export default function EmptyState() {
  return (
    <div className="mx-auto grid max-w-5xl animate-fade-up gap-3 pt-4 sm:grid-cols-3">
      {TILES.map(({ icon: Icon, title, body }) => (
        <div key={title} className="glass p-5">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-cyan-400/20 to-indigo-500/20 text-emerald-300">
            <Icon className="h-[18px] w-[18px]" />
          </div>
          <div className="mt-4 text-sm font-semibold text-white">{title}</div>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-400">{body}</p>
        </div>
      ))}
    </div>
  );
}