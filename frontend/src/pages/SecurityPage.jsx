import { AlertTriangle, Ban, CheckCircle2, Database, Lock, ShieldCheck, Trash2 } from 'lucide-react';
import { timeAgo } from '../lib/format.js';
import { Badge, CARD, ConfirmButton, EmptyPanel, PageHeader, SectionTitle } from '../shell/ui.jsx';

const BLOCKED_KEYWORDS = [
  'INSERT', 'UPDATE', 'DELETE', 'DROP', 'ALTER', 'TRUNCATE', 'CREATE', 'GRANT', 'REVOKE', 'COPY', 'CALL', 'EXEC', 'EXECUTE', 'MERGE',
];

const OTHER_BLOCKS = [
  'Stacked statements (SELECT ...; DROP ...)',
  'SELECT ... INTO',
  'UNION / INTERSECT / EXCEPT',
  'FOR UPDATE / FOR SHARE locking clauses',
  'System catalogs (pg_*, information_schema)',
  'Dangerous functions (dblink, lo_*, set_config, nextval ...)',
  'Escape strings (E\'...\') and dollar quoting',
  'Any table that is not on the allow-list',
];

const GUARANTEES = [
  { icon: Lock, title: 'Read-only database role', text: 'AI-generated SQL runs as a role that only has SELECT on approved tables.' },
  { icon: ShieldCheck, title: 'AST-validated, then re-serialised', text: 'Every query is parsed into an abstract syntax tree. The SQL that executes is rebuilt from that tree, never the raw model output.' },
  { icon: Database, title: 'Row and time limits', text: 'Results are capped at 500 rows and each statement has a database timeout.' },
  { icon: CheckCircle2, title: 'Separate upload role', text: 'CSV uploads are written with parameterised batch inserts by a dedicated writer role that is never used for AI-generated SQL.' },
];

const OUTCOME = {
  passed: { tone: 'emerald', label: 'passed' },
  blocked: { tone: 'rose', label: 'blocked' },
  failed: { tone: 'amber', label: 'failed' },
};

export default function SecurityPage({ schema, validationLog, onClearLog, health }) {
  const allowed = schema.tables.filter((t) => !t.uploaded).map((t) => t.name);
  const passed = validationLog.filter((e) => e.outcome === 'passed').length;
  const blocked = validationLog.filter((e) => e.outcome === 'blocked').length;
  const failed = validationLog.filter((e) => e.outcome === 'failed').length;
  const online = health.status === 'online';

  return (
    <div>
      <PageHeader
        icon={ShieldCheck}
        title="Security Center"
        subtitle="How QueryForge keeps AI-generated SQL read-only, and what the guardrail did recently."
        actions={
          <Badge tone={online ? 'emerald' : 'amber'}>
            <span className={`h-1.5 w-1.5 rounded-full ${online ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            {online ? 'Guardrail enforced server-side' : 'API not reachable'}
          </Badge>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2">
        {GUARANTEES.map(({ icon: Icon, title, text }) => (
          <div key={title} className={CARD}>
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Icon className="h-4 w-4 text-emerald-400" />
              {title}
            </div>
            <p className="mt-2 text-sm text-slate-400">{text}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className={CARD}>
          <SectionTitle aside={<Badge tone="rose">blocked</Badge>}>DDL / DML keywords</SectionTitle>
          <div className="flex flex-wrap gap-1.5">
            {BLOCKED_KEYWORDS.map((k) => (
              <Badge key={k} tone="rose">
                <Ban className="h-3 w-3" />
                {k}
              </Badge>
            ))}
          </div>
          <ul className="mt-4 space-y-1.5 text-sm text-slate-400">
            {OTHER_BLOCKS.map((b) => (
              <li key={b} className="flex items-start gap-2">
                <Ban className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400/80" />
                <span>{b}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className={CARD}>
          <SectionTitle aside={<Badge tone="emerald">allow-list</Badge>}>Allowed tables</SectionTitle>
          <div className="flex flex-wrap gap-1.5">
            {allowed.length === 0 && <span className="text-sm text-slate-500">Schema not loaded yet.</span>}
            {allowed.map((t) => (
              <Badge key={t} tone="cyan">
                {t}
              </Badge>
            ))}
            <Badge tone="emerald">csv_* (uploaded, 24 h)</Badge>
          </div>
          <p className="mt-4 text-sm text-slate-500">
            Anything else is rejected before it reaches the database. Uploaded CSV tables are added to the allow-list only
            while they are registered, and removed when they expire.
          </p>
        </section>
      </div>

      <section className="mt-6">
        <SectionTitle
          aside={
            <ConfirmButton icon={Trash2} onConfirm={onClearLog} disabled={validationLog.length === 0}>
              Clear log
            </ConfirmButton>
          }
        >
          Recent validation checks
        </SectionTitle>
        <div className="mb-3 flex flex-wrap gap-2">
          <Badge tone="emerald">{passed} passed</Badge>
          <Badge tone="rose">{blocked} blocked</Badge>
          <Badge tone="amber">{failed} failed</Badge>
        </div>
        {validationLog.length === 0 ? (
          <EmptyPanel icon={ShieldCheck} title="No checks recorded yet">
            Every question you run in the Query Analyzer is logged here with the outcome of the guardrail (kept in this browser).
          </EmptyPanel>
        ) : (
          <ul className="space-y-2">
            {validationLog.map((e) => {
              const o = OUTCOME[e.outcome] ?? OUTCOME.failed;
              return (
                <li key={e.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-800/80 bg-slate-900/60 px-4 py-3">
                  <Badge tone={o.tone}>
                    {e.outcome === 'blocked' ? <AlertTriangle className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3" />}
                    {o.label}
                  </Badge>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm text-slate-200">{e.question || '(no question)'}</div>
                    {e.detail && <div className="truncate font-mono text-[11px] text-slate-500">{e.detail}</div>}
                  </div>
                  <span className="font-mono text-[11px] text-slate-500">{timeAgo(e.at)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
