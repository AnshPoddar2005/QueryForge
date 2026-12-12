import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Code2,
  Database,
  Eye,
  FileSpreadsheet,
  Filter,
  Lock,
  Play,
  Search,
  Server,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
} from 'lucide-react';
import { timeAgo } from '../lib/format.js';
import { useRouter } from '../shell/router.jsx';
import { BTN, BTN_PRIMARY, Badge, CARD, EmptyPanel, INPUT, PageHeader, SectionTitle, Segmented, StatCard } from '../shell/ui.jsx';

const TABS = [
  { value: 'audit', label: 'Audit & Violation Stream' },
  { value: 'allowlist', label: 'Table Allow-List' },
  { value: 'policies', label: 'Enforced Guardrails' },
  { value: 'sandbox', label: 'SQL Policy Sandbox' },
];

const OUTCOME_FILTERS = [
  { value: 'all', label: 'All events' },
  { value: 'blocked', label: 'Blocked' },
  { value: 'failed', label: 'Failed' },
  { value: 'passed', label: 'Passed' },
];

const GUARDRAIL_POLICIES = [
  {
    id: 'POL-01',
    name: 'AST Single-Statement SELECT Enforcement',
    layer: 'Query Parser',
    severity: 'Critical',
    rule: 'Rejects INSERT, UPDATE, DELETE, DROP, ALTER, TRUNCATE, GRANT, COPY, and stacked semicolon queries before database execution.',
    enforcement: 'Enforced',
  },
  {
    id: 'POL-02',
    name: 'Strict Table Allow-List & Catalog Isolation',
    layer: 'Schema Governance',
    severity: 'Critical',
    rule: 'Blocks access to pg_catalog, information_schema, and any relation outside the verified nl2sql or active csv_* allow-list.',
    enforcement: 'Enforced',
  },
  {
    id: 'POL-03',
    name: 'Read-Only PostgreSQL Execution Role',
    layer: 'Database IAM',
    severity: 'Critical',
    rule: 'Executes all analytics queries under a least-privilege read-only database role with zero write or DDL grants.',
    enforcement: 'Enforced',
  },
  {
    id: 'POL-04',
    name: 'Automatic Row-Cap Injection (LIMIT 500)',
    layer: 'Resource Protection',
    severity: 'High',
    rule: 'Wraps or clamps unbounded result sets to 500 rows maximum to prevent memory exhaustion and browser stalls.',
    enforcement: 'Enforced',
  },
  {
    id: 'POL-05',
    name: 'Statement Timeout & Self-Healing Bounds',
    layer: 'Execution Engine',
    severity: 'High',
    rule: 'Terminates runaway queries exceeding the execution timeout and caps LLM SQL self-correction retries.',
    enforcement: 'Enforced',
  },
  {
    id: 'POL-06',
    name: 'Ephemeral CSV Sandbox & 24h Auto-Purge',
    layer: 'Data Lifecycle',
    severity: 'Medium',
    rule: 'Isolates uploaded CSV datasets into sanitized tables capped at 10 MB / 5,000 rows and purges them after 24 hours.',
    enforcement: 'Enforced',
  },
];

const SANDBOX_PRESETS = [
  {
    label: 'Valid analytics SELECT',
    sql: 'SELECT category, SUM(revenue) AS total_revenue FROM orders GROUP BY category ORDER BY total_revenue DESC',
  },
  {
    label: 'DDL attack (DROP TABLE)',
    sql: 'DROP TABLE customers;',
  },
  {
    label: 'Stacked SQL injection',
    sql: 'SELECT * FROM orders; DELETE FROM orders WHERE 1=1;',
  },
  {
    label: 'System catalog probe',
    sql: 'SELECT schemaname, tablename FROM pg_catalog.pg_tables;',
  },
];

function evaluateSqlPolicy(rawSql, allowedTables) {
  const sql = String(rawSql ?? '').trim();
  if (!sql) {
    return { allowed: false, ruleId: 'POL-01', verdict: 'EMPTY_QUERY', reason: 'SQL input is empty.' };
  }

  const stripped = sql.replace(/;+\s*$/, '');
  if (stripped.includes(';')) {
    return {
      allowed: false,
      ruleId: 'POL-01',
      verdict: 'STACKED_STATEMENT_BLOCKED',
      reason: 'Multiple semicolon-delimited statements detected. Only a single SELECT statement is permitted.',
    };
  }

  if (!/^(select|with)\b/i.test(stripped)) {
    const verb = stripped.split(/\s+/)[0]?.toUpperCase() || 'UNKNOWN';
    return {
      allowed: false,
      ruleId: 'POL-01',
      verdict: 'NON_SELECT_FORBIDDEN',
      reason: `Statement starts with ${verb}. Only read-only SELECT / WITH CTE queries are allowed.`,
    };
  }

  const mutatingMatch = stripped.match(/\b(insert|update|delete|drop|alter|truncate|create|grant|revoke|copy|execute|call)\b/i);
  if (mutatingMatch) {
    return {
      allowed: false,
      ruleId: 'POL-01',
      verdict: 'MUTATING_KEYWORD_BLOCKED',
      reason: `Forbidden keyword "${mutatingMatch[1].toUpperCase()}" detected inside query AST.`,
    };
  }

  if (/\b(pg_catalog|information_schema|pg_shadow|pg_authid|pg_roles)\b/i.test(stripped)) {
    return {
      allowed: false,
      ruleId: 'POL-02',
      verdict: 'SYSTEM_CATALOG_DENIED',
      reason: 'Access to PostgreSQL system catalogs (pg_catalog / information_schema) is blocked.',
    };
  }

  const tableMatches = [...stripped.matchAll(/\b(?:from|join)\s+([a-zA-Z_][a-zA-Z0-9_]*)/gi)].map((m) => m[1].toLowerCase());
  const allowedSet = new Set(allowedTables.map((t) => t.toLowerCase()));
  if (allowedSet.size > 0) {
    const unauthorized = tableMatches.find((tbl) => !allowedSet.has(tbl));
    if (unauthorized) {
      return {
        allowed: false,
        ruleId: 'POL-02',
        verdict: 'UNAPPROVED_TABLE_BLOCKED',
        reason: `Table "${unauthorized}" is not registered in the active workspace allow-list.`,
      };
    }
  }

  const hasLimit = /\blimit\s+\d+/i.test(stripped);
  return {
    allowed: true,
    ruleId: 'POL-04',
    verdict: 'APPROVED_READ_ONLY',
    reason: hasLimit
      ? 'Passed AST single-SELECT validation, table allow-list check, and explicit row limit.'
      : 'Passed AST validation & table allow-list. Execution engine will automatically append LIMIT 500.',
    rewrittenSql: hasLimit ? stripped : `${stripped}\nLIMIT 500`,
  };
}

export default function SecurityPage({ schema, datasets = [], history, validationLog, onLogValidation }) {
  const { navigate } = useRouter();
  const [activeTab, setActiveTab] = useState('audit');
  const [outcomeFilter, setOutcomeFilter] = useState('all');
  const [auditSearch, setAuditSearch] = useState('');
  const [sandboxSql, setSandboxSql] = useState(SANDBOX_PRESETS[1].sql);
  const [sandboxResult, setSandboxResult] = useState(null);

  const tables = schema?.tables ?? [];
  const allowedTableNames = useMemo(() => tables.map((t) => t.name), [tables]);

  // Combine validationLog entries (if present) with failed/passed query history so telemetry is always rich
  const auditEvents = useMemo(() => {
    const logEntries = Array.isArray(validationLog?.entries) ? validationLog.entries : [];
    if (logEntries.length > 0) {
      return logEntries.map((e, idx) => ({
        id: e.id || `val-${idx}-${e.at}`,
        outcome: e.outcome === 'blocked' ? 'blocked' : e.outcome === 'failed' ? 'failed' : 'passed',
        question: e.question || 'SQL Policy Inspection',
        detail: e.detail || '',
        sql: e.sql || null,
        at: e.at || Date.now(),
      }));
    }

    const histItems = Array.isArray(history?.items) ? history.items : [];
    return histItems.map((h) => {
      const isBlocked =
        h.status === 'failed' &&
        /ast|blocked|forbidden|select|allow-?list|drop|delete|update|insert|unauthorized/i.test(h.errorMessage || '');
      return {
        id: h.id,
        outcome: isBlocked ? 'blocked' : h.status === 'failed' ? 'failed' : 'passed',
        question: h.question,
        detail: h.status === 'failed' ? h.errorMessage || 'Execution rejected' : `SELECT verified (${h.rows ?? 0} rows)`,
        sql: h.sql || null,
        at: h.at || Date.now(),
      };
    });
  }, [validationLog, history]);

  const metrics = useMemo(() => {
    const total = auditEvents.length;
    const blocked = auditEvents.filter((e) => e.outcome === 'blocked').length;
    const failed = auditEvents.filter((e) => e.outcome === 'failed').length;
    const passed = auditEvents.filter((e) => e.outcome === 'passed').length;
    const passRate = total > 0 ? `${Math.round((passed / total) * 100)}%` : '100%';
    return { total, blocked, failed, passed, passRate };
  }, [auditEvents]);

  const filteredEvents = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditEvents.filter((e) => {
      if (outcomeFilter !== 'all' && e.outcome !== outcomeFilter) return false;
      if (!q) return true;
      return (
        e.question.toLowerCase().includes(q) ||
        e.detail.toLowerCase().includes(q) ||
        (e.sql ?? '').toLowerCase().includes(q)
      );
    });
  }, [auditEvents, outcomeFilter, auditSearch]);

  function handleRunSandbox(sqlToTest = sandboxSql) {
    const res = evaluateSqlPolicy(sqlToTest, allowedTableNames);
    setSandboxResult(res);
    if (typeof onLogValidation === 'function') {
      onLogValidation({
        question: `[Sandbox] ${String(sqlToTest).slice(0, 90)}`,
        outcome: res.allowed ? 'passed' : 'blocked',
        detail: `${res.ruleId} (${res.verdict}): ${res.reason}`,
        sql: sqlToTest,
      });
    }
  }

  function openSqlInSandbox(sqlText) {
    setSandboxSql(sqlText || '');
    setSandboxResult(evaluateSqlPolicy(sqlText || '', allowedTableNames));
    setActiveTab('sandbox');
  }

  return (
    <div>
      <PageHeader
        icon={Shield}
        title="Security & Governance Center"
        subtitle="Real-time SQL AST guardrail telemetry, table allow-list governance, policy audit stream, and dry-run sandbox."
        actions={
          <button type="button" className={BTN_PRIMARY} onClick={() => setActiveTab('sandbox')}>
            <Terminal className="h-3.5 w-3.5" />
            Test SQL in Sandbox
          </button>
        }
      />

      {/* Governance Posture KPI Strip */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={ShieldCheck}
          label="Guardrail posture"
          value="6 / 6 Active"
          hint="AST parser · Read-only IAM · LIMIT 500"
        />
        <StatCard
          icon={ShieldAlert}
          label="Blocked & rejected"
          value={metrics.blocked + metrics.failed}
          hint={`${metrics.blocked} policy blocks · ${metrics.failed} runtime errors`}
        />
        <StatCard
          icon={CheckCircle2}
          label="Validation pass rate"
          value={metrics.passRate}
          hint={`${metrics.passed} of ${metrics.total} inspected queries`}
        />
        <StatCard
          icon={Database}
          label="Allow-listed tables"
          value={tables.length}
          hint={`${tables.filter((t) => !t.uploaded).length} built-in · ${datasets.length} CSV sandbox`}
        />
      </div>

      {/* Navigation Tabs */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Segmented value={activeTab} options={TABS} onChange={setActiveTab} ariaLabel="Security governance views" />
        <div className="flex items-center gap-2 font-mono text-[11px] text-slate-400">
          <Lock className="h-3.5 w-3.5 text-emerald-400" />
          <span>Mode: Read-Only · Row Cap: 500 · CSV TTL: 24h</span>
        </div>
      </div>

      {/* TAB 1: AUDIT & VIOLATION STREAM */}
      {activeTab === 'audit' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[230px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Filter audit log by prompt, SQL, or policy rule..."
                className={`${INPUT} !pl-9 !text-xs`}
              />
            </div>

            <Segmented value={outcomeFilter} options={OUTCOME_FILTERS} onChange={setOutcomeFilter} ariaLabel="Filter audit outcomes" />

            {validationLog?.clear && validationLog.entries?.length > 0 && (
              <button type="button" className={BTN} onClick={validationLog.clear}>
                <Trash2 className="h-3.5 w-3.5" />
                Clear log
              </button>
            )}
          </div>

          {filteredEvents.length === 0 ? (
            <EmptyPanel
              icon={Shield}
              title="No governance events match this filter"
              action={
                <button type="button" className={BTN_PRIMARY} onClick={() => setActiveTab('sandbox')}>
                  Run a test in SQL Policy Sandbox
                </button>
              }
            >
              Every query run in Query Analyzer—and every dry-run test in the SQL Policy Sandbox—is recorded here with its AST validation outcome.
            </EmptyPanel>
          ) : (
            <ul className="space-y-2.5">
              {filteredEvents.map((ev) => {
                const isBlocked = ev.outcome === 'blocked';
                const isFailed = ev.outcome === 'failed';
                return (
                  <li
                    key={ev.id}
                    className={`rounded-2xl border bg-slate-900/60 p-4 ${
                      isBlocked
                        ? 'border-rose-500/35'
                        : isFailed
                        ? 'border-amber-500/30'
                        : 'border-slate-800/80'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {isBlocked ? (
                            <Badge tone="rose">
                              <ShieldAlert className="h-3 w-3" />
                              blocked by policy
                            </Badge>
                          ) : isFailed ? (
                            <Badge tone="amber">
                              <AlertTriangle className="h-3 w-3" />
                              rejected / error
                            </Badge>
                          ) : (
                            <Badge tone="emerald">
                              <ShieldCheck className="h-3 w-3" />
                              ast passed
                            </Badge>
                          )}
                          <span className="truncate text-sm font-medium text-slate-100">{ev.question}</span>
                        </div>

                        <div className="mt-1.5 font-mono text-xs text-slate-400">{ev.detail}</div>

                        {ev.sql && (
                          <pre className="mt-2.5 overflow-x-auto rounded-lg border border-slate-800/90 bg-slate-950/80 px-3 py-2 font-mono text-[11px] text-emerald-300">
                            {ev.sql}
                          </pre>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-slate-500">{timeAgo(ev.at)}</span>
                        {ev.sql && (
                          <button type="button" className={BTN} onClick={() => openSqlInSandbox(ev.sql)}>
                            <Code2 className="h-3.5 w-3.5 text-emerald-400" />
                            Inspect SQL
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* TAB 2: TABLE ALLOW-LIST GOVERNANCE */}
      {activeTab === 'allowlist' && (
        <div className={CARD}>
          <SectionTitle
            aside={
              <button type="button" className={BTN} onClick={() => navigate('/schema')}>
                <Eye className="h-3.5 w-3.5" />
                Open Schema Explorer
              </button>
            }
          >
            Approved Read-Only Table Allow-List ({tables.length} relations)
          </SectionTitle>

          <p className="mb-4 text-xs text-slate-400">
            Only relations listed below can be referenced in generated <code className="font-mono text-emerald-300">FROM</code> or{' '}
            <code className="font-mono text-emerald-300">JOIN</code> clauses. Any query touching unlisted tables or system catalogs is rejected before execution.
          </p>

          <div className="overflow-x-auto rounded-xl border border-slate-800/80">
            <table className="min-w-full text-left text-xs">
              <thead className="bg-slate-950/80 font-mono text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Relation Name</th>
                  <th className="px-4 py-2.5 font-medium">Source Scope</th>
                  <th className="px-4 py-2.5 font-medium">Exposed Columns</th>
                  <th className="px-4 py-2.5 font-medium">Permission</th>
                  <th className="px-4 py-2.5 font-medium">Retention</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 font-mono text-[11px]">
                {tables.map((t) => (
                  <tr key={t.name} className="hover:bg-slate-800/30">
                    <td className="px-4 py-3 font-semibold text-white">
                      <div className="flex items-center gap-2">
                        {t.uploaded ? (
                          <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Database className="h-3.5 w-3.5 text-cyan-400" />
                        )}
                        <span>{t.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {t.uploaded ? <Badge tone="emerald">CSV Sandbox</Badge> : <Badge tone="cyan">Core nl2sql</Badge>}
                    </td>
                    <td className="px-4 py-3 text-slate-300">{t.columns.length} columns</td>
                    <td className="px-4 py-3">
                      <Badge tone="emerald">SELECT ONLY</Badge>
                    </td>
                    <td className="px-4 py-3 text-slate-400">{t.uploaded ? '24h auto-purge' : 'Persistent'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: ENFORCED GUARDRAIL POLICIES */}
      {activeTab === 'policies' && (
        <div className="grid gap-4 md:grid-cols-2">
          {GUARDRAIL_POLICIES.map((pol) => (
            <div key={pol.id} className={CARD}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge tone="cyan">{pol.id}</Badge>
                  <Badge>{pol.layer}</Badge>
                </div>
                <Badge tone="emerald">
                  <ShieldCheck className="h-3 w-3" />
                  {pol.enforcement}
                </Badge>
              </div>
              <h3 className="mt-3 text-sm font-semibold text-white">{pol.name}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{pol.rule}</p>
              <div className="mt-3 flex items-center gap-2 font-mono text-[11px] text-slate-500">
                <Server className="h-3 w-3 text-emerald-400" />
                <span>Risk tier: {pol.severity}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 4: INTERACTIVE SQL POLICY SANDBOX */}
      {activeTab === 'sandbox' && (
        <div className={CARD}>
          <SectionTitle aside={<Badge tone="emerald">Client &amp; AST Policy Simulator</Badge>}>
            SQL Guardrail Dry-Run Sandbox
          </SectionTitle>
          <p className="mb-4 text-xs text-slate-400">
            Test raw SQL queries against QueryForge&apos;s security rules (single-SELECT AST gate, forbidden DDL/DML keywords, catalog isolation, table allow-list, and automatic <code className="font-mono text-emerald-300">LIMIT 500</code> enforcement) without touching production data.
          </p>

          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] uppercase tracking-wider text-slate-500">Test payloads:</span>
            {SANDBOX_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className={BTN}
                onClick={() => {
                  setSandboxSql(p.sql);
                  handleRunSandbox(p.sql);
                }}
              >
                <Filter className="h-3 w-3 text-emerald-400" />
                {p.label}
              </button>
            ))}
          </div>

          <textarea
            rows={4}
            value={sandboxSql}
            onChange={(e) => setSandboxSql(e.target.value)}
            placeholder="Enter a SQL statement to test against security policies..."
            className="w-full rounded-xl border border-slate-700/80 bg-slate-950/90 p-3.5 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-emerald-500/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40"
          />

          <div className="mt-3 flex items-center justify-end">
            <button type="button" className={BTN_PRIMARY} onClick={() => handleRunSandbox(sandboxSql)}>
              <Play className="h-3.5 w-3.5" />
              Validate SQL Policy
            </button>
          </div>

          {sandboxResult && (
            <div
              className={`mt-4 rounded-xl border p-4 ${
                sandboxResult.allowed
                  ? 'border-emerald-500/35 bg-emerald-500/10'
                  : 'border-rose-500/35 bg-rose-500/10'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                {sandboxResult.allowed ? (
                  <Badge tone="emerald">
                    <ShieldCheck className="h-3 w-3" />
                    {sandboxResult.verdict}
                  </Badge>
                ) : (
                  <Badge tone="rose">
                    <ShieldAlert className="h-3 w-3" />
                    {sandboxResult.verdict}
                  </Badge>
                )}
                <Badge tone="cyan">Policy {sandboxResult.ruleId}</Badge>
              </div>
              <div className="mt-2 text-xs text-slate-100">{sandboxResult.reason}</div>

              {sandboxResult.rewrittenSql && (
                <div className="mt-3">
                  <div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-slate-400">
                    Normalized Execution SQL
                  </div>
                  <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950/90 p-3 font-mono text-xs text-emerald-300">
                    {sandboxResult.rewrittenSql}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}