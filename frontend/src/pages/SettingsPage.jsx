import { Gauge, Loader2, RefreshCw, RotateCcw, Settings, Trash2 } from 'lucide-react';
import { API_BASE_LABEL } from '../lib/apiBase.js';
import { ROW_LIMITS, VIZ_MODES } from '../hooks/useSettings.js';
import { BTN, Badge, CARD, ConfirmButton, PageHeader, SectionTitle, Segmented, Toggle } from '../shell/ui.jsx';

const VIZ_OPTIONS = VIZ_MODES.map((m) => ({ value: m, label: m === 'auto' ? 'Auto' : m[0].toUpperCase() + m.slice(1) }));
const LIMIT_OPTIONS = ROW_LIMITS.map((n) => ({ value: n, label: String(n) }));

function statusTone(status) {
  if (status === 'online' || status === 'ready') return 'emerald';
  if (status === 'offline' || status === 'error') return 'rose';
  return 'amber';
}

export default function SettingsPage({
  settings,
  onUpdate,
  onReset,
  health,
  schema,
  onRefreshSchema,
  counts,
  onClearHistory,
  onClearSaved,
  onClearDatasets,
  onClearValidation,
}) {
  const busy = schema.status === 'loading' || schema.status === 'refreshing';

  return (
    <div>
      <PageHeader
        icon={Settings}
        title="Settings"
        subtitle="Preferences are stored in this browser only."
        actions={
          <button type="button" className={BTN} onClick={onReset}>
            <RotateCcw className="h-3.5 w-3.5" />
            Reset to defaults
          </button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <section className={CARD}>
          <SectionTitle>Results display</SectionTitle>
          <div className="space-y-5">
            <div>
              <div className="mb-2 text-sm font-medium text-slate-200">Default visualization</div>
              <Segmented
                value={settings.defaultViz}
                options={VIZ_OPTIONS}
                onChange={(v) => onUpdate({ defaultViz: v })}
                ariaLabel="Default visualization"
              />
              <p className="mt-2 text-xs text-slate-500">Auto keeps the chart type suggested for each result.</p>
            </div>
            <div>
              <div className="mb-2 text-sm font-medium text-slate-200">Rows shown in charts and tables</div>
              <Segmented
                value={settings.rowLimit}
                options={LIMIT_OPTIONS}
                onChange={(v) => onUpdate({ rowLimit: v })}
                ariaLabel="Display row limit"
              />
              <p className="mt-2 text-xs text-slate-500">The server always caps queries at 500 rows; this only trims what is displayed.</p>
            </div>
            <div className="divide-y divide-slate-800/80 border-t border-slate-800/80">
              <Toggle
                checked={settings.showKpis}
                onChange={(v) => onUpdate({ showKpis: v })}
                label="Show KPI strip"
                description="Summary figures above each result."
              />
              <Toggle
                checked={settings.showSql}
                onChange={(v) => onUpdate({ showSql: v })}
                label="Show generated SQL"
                description="The SQL drawer below each result."
              />
            </div>
          </div>
        </section>

        <section className={CARD}>
          <SectionTitle
            aside={
              <button type="button" className={BTN} onClick={onRefreshSchema} disabled={busy}>
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                Re-check
              </button>
            }
          >
            Backend API
          </SectionTitle>
          <dl className="space-y-3 text-sm">
            <div className="flex items-center gap-3">
              <dt className="w-28 shrink-0 text-slate-400">Base URL</dt>
              <dd className="min-w-0 truncate font-mono text-xs text-slate-200">{API_BASE_LABEL}</dd>
            </div>
            <div className="flex items-center gap-3">
              <dt className="w-28 shrink-0 text-slate-400">Health</dt>
              <dd className="flex items-center gap-2">
                <Badge tone={statusTone(health.status)}>{health.status}</Badge>
                {health.status === 'online' && health.latencyMs != null && (
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-400">
                    <Gauge className="h-3 w-3" />
                    {health.latencyMs} ms
                  </span>
                )}
              </dd>
            </div>
            <div className="flex items-center gap-3">
              <dt className="w-28 shrink-0 text-slate-400">GET /schema</dt>
              <dd className="flex items-center gap-2">
                <Badge tone={statusTone(schema.status)}>{schema.status === 'ready' ? 'ok' : schema.status}</Badge>
                {schema.status === 'ready' && <span className="font-mono text-[11px] text-slate-400">{schema.tables.length} tables</span>}
              </dd>
            </div>
            <div className="flex items-center gap-3">
              <dt className="w-28 shrink-0 text-slate-400">POST /query</dt>
              <dd className="text-xs text-slate-500">checked when you run a question</dd>
            </div>
            <div className="flex items-center gap-3">
              <dt className="w-28 shrink-0 text-slate-400">POST /upload</dt>
              <dd className="text-xs text-slate-500">checked when you upload a CSV</dd>
            </div>
          </dl>
          {schema.status === 'error' && schema.error && <p className="mt-3 text-xs text-rose-300">{schema.error}</p>}
        </section>

        <section className={`${CARD} lg:col-span-2`}>
          <SectionTitle>Local data</SectionTitle>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: 'Query history', count: counts.history, onClear: onClearHistory },
              { label: 'Saved queries', count: counts.saved, onClear: onClearSaved },
              { label: 'Uploaded dataset list', count: counts.datasets, onClear: onClearDatasets },
              { label: 'Validation log', count: counts.validation, onClear: onClearValidation },
            ].map((row) => (
              <div key={row.label} className="rounded-xl border border-slate-800/80 bg-slate-950/40 p-4">
                <div className="text-sm font-medium text-slate-200">{row.label}</div>
                <div className="mt-1 font-mono text-[11px] text-slate-500">{row.count} stored</div>
                <div className="mt-3">
                  <ConfirmButton icon={Trash2} onConfirm={row.onClear} disabled={row.count === 0}>
                    Clear
                  </ConfirmButton>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Clearing the dataset list only forgets uploads in this browser. The server removes the tables itself after 24 hours.
          </p>
        </section>
      </div>
    </div>
  );
}
