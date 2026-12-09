import { AlertTriangle, CloudOff, Gauge, RefreshCw, ShieldAlert, Sparkles, X } from 'lucide-react';

const TONES = {
  rose: {
    box: 'border-rose-400/30 bg-gradient-to-br from-rose-500/[0.12] to-rose-500/[0.03]',
    icon: 'bg-rose-500/15 text-rose-300',
    badge: 'border-rose-400/30 bg-rose-400/10 text-rose-200',
  },
  amber: {
    box: 'border-amber-400/30 bg-gradient-to-br from-amber-500/[0.10] to-amber-500/[0.02]',
    icon: 'bg-amber-500/15 text-amber-300',
    badge: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
  },
};

const VARIANTS = {
  blocked: { tone: 'rose', icon: ShieldAlert, badge: 'JSqlParser AST guardrail' },
  network: { tone: 'amber', icon: CloudOff, badge: 'Connection' },
  timeout: { tone: 'amber', icon: CloudOff, badge: 'Timeout' },
  rate_limited: { tone: 'amber', icon: Gauge, badge: 'Rate limit' },
  llm: { tone: 'amber', icon: Sparkles, badge: 'AI model' },
  sql_failed: { tone: 'amber', icon: AlertTriangle, badge: 'SQL execution' },
  invalid: { tone: 'amber', icon: AlertTriangle, badge: 'Input' },
  server: { tone: 'rose', icon: AlertTriangle, badge: 'Server' },
};

export default function ErrorBanner({ error, onRetry, onDismiss }) {
  const v = VARIANTS[error.kind] ?? VARIANTS.server;
  const tone = TONES[v.tone];
  const Icon = v.icon;
  const blocked = error.kind === 'blocked';
  const offline = error.kind === 'network';

  return (
    <div role="alert" className={`animate-fade-up rounded-2xl border p-5 sm:p-6 ${tone.box}`}>
      <div className="flex items-start gap-4">
        <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${tone.icon}`}>
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-white">{error.title}</h3>
            <span className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] ${tone.badge}`}>{v.badge}</span>
            {error.status > 0 && <span className="font-mono text-[11px] text-slate-500">HTTP {error.status}</span>}
          </div>

          {blocked ? (
            <div className="mt-2 space-y-3 text-sm text-slate-300">
              <p>
                {error.detail ||
                  'The generated SQL was rejected before it could run. Your data was not modified.'}
              </p>
              <ul className="space-y-1.5 text-slate-400">
                <li className="flex gap-2"><span className="text-rose-300">&bull;</span>Only a single read-only SELECT statement is ever executed.</li>
                <li className="flex gap-2"><span className="text-rose-300">&bull;</span>Only customers, products, orders and order_items can be queried.</li>
                <li className="flex gap-2"><span className="text-rose-300">&bull;</span>DROP / DELETE / UPDATE / INSERT / ALTER, UNION and system catalogs are rejected.</li>
              </ul>
              <p className="text-slate-400">Try a question that reads data, such as &ldquo;Order count by status&rdquo;.</p>
            </div>
          ) : (
            <p className="mt-2 text-sm text-slate-300">{error.detail}</p>
          )}

          {offline && (
            <div className="mt-3 rounded-lg border border-white/10 bg-black/30 p-3 font-mono text-xs leading-6 text-slate-300">
              <div className="text-slate-500"># make sure the stack is running</div>
              <div>docker compose up -d</div>
              <div>cd backend &amp;&amp; mvn spring-boot:run</div>
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            {onRetry && !blocked && (
              <button type="button" className="btn" onClick={onRetry}>
                <RefreshCw className="h-4 w-4" />
                Try again
              </button>
            )}
            <button type="button" className="btn" onClick={onDismiss}>
              <X className="h-4 w-4" />
              Dismiss
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}