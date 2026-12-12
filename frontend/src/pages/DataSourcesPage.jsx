import { Check, Database, Layers, Network, Table, Terminal, Trash2 } from 'lucide-react';
import CsvUploadButton from '../components/CsvUploadButton.jsx';
import { useRouter } from '../shell/router.jsx';
import { BTN, BTN_PRIMARY, Badge, CARD, EmptyPanel, PageHeader, SectionTitle } from '../shell/ui.jsx';

export default function DataSourcesPage({ schema, datasets, activeName, loading, onUseDataset, onForget, onUploaded, onRefresh }) {
  const { navigate } = useRouter();
  const ready = schema.status === 'ready' || schema.status === 'refreshing';
  const business = schema.tables.filter((t) => !t.uploaded);
  const columnTotal = business.reduce((sum, t) => sum + t.columns.length, 0);
  const defaultActive = activeName === null;

  return (
    <div>
      <PageHeader
        icon={Database}
        title="Data Sources"
        subtitle="Built-in PostgreSQL tables and the CSV datasets you uploaded. Pick one to query it in the Analyzer."
        actions={
          <>
            <button type="button" className={BTN} onClick={onRefresh} disabled={schema.status === 'loading' || schema.status === 'refreshing'}>
              Refresh
            </button>
            <CsvUploadButton onUploaded={onUploaded} disabled={loading} />
          </>
        }
      />

      <SectionTitle>Built-in</SectionTitle>
      <section className={`${CARD} ${defaultActive ? 'border-emerald-500/30' : ''}`}>
        <div className="flex flex-wrap items-start gap-4">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-cyan-500/25 bg-cyan-500/10 text-cyan-300">
            <Database className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <div className="text-sm font-semibold text-white">PostgreSQL &middot; nl2sql</div>
              <Badge tone="cyan">read-only</Badge>
              {defaultActive && (
                <Badge tone="emerald">
                  <Check className="h-3 w-3" />
                  active
                </Badge>
              )}
            </div>
            <div className="mt-1 text-xs text-slate-400">
              {ready ? `${business.length} tables \u00b7 ${columnTotal} columns` : 'Loading schema...'}
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {business.map((t) => (
                <Badge key={t.name}>
                  {t.name} &middot; {t.columns.length} cols
                </Badge>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BTN} onClick={() => navigate('/schema')}>
              <Network className="h-3.5 w-3.5" />
              Schema
            </button>
            <button type="button" className={BTN_PRIMARY} onClick={() => onUseDataset(null)}>
              <Terminal className="h-3.5 w-3.5" />
              Use in Analyzer
            </button>
          </div>
        </div>
      </section>

      <div className="mt-8">
        <SectionTitle aside={<Badge>{datasets.length} uploaded</Badge>}>Uploaded CSV datasets</SectionTitle>
        {datasets.length === 0 ? (
          <EmptyPanel
            icon={Table}
            title="No CSV datasets yet"
            action={<CsvUploadButton onUploaded={onUploaded} disabled={loading} />}
          >
            Upload a .csv (up to 5,000 rows and 40 columns). It becomes a queryable table for 24 hours.
          </EmptyPanel>
        ) : (
          <ul className="space-y-3">
            {datasets.map((d) => {
              const active = activeName === d.tableName;
              return (
                <li key={d.tableName} className={`${CARD} ${active ? 'border-emerald-500/30' : ''}`}>
                  <div className="flex flex-wrap items-start gap-4">
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-300">
                      <Layers className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="truncate font-mono text-sm font-semibold text-white">{d.tableName}</div>
                        {active && (
                          <Badge tone="emerald">
                            <Check className="h-3 w-3" />
                            active
                          </Badge>
                        )}
                        {!d.available && <Badge tone="amber">not found on server</Badge>}
                      </div>
                      <div className="mt-1 text-xs text-slate-400">
                        {d.rowCount != null ? `${d.rowCount} rows \u00b7 ` : ''}
                        {d.columns.length} columns
                      </div>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {d.columns.slice(0, 8).map((c) => (
                          <Badge key={c.name}>
                            {c.name}
                            {c.type ? <span className="text-slate-500"> {c.type}</span> : null}
                          </Badge>
                        ))}
                        {d.columns.length > 8 && <Badge>+{d.columns.length - 8} more</Badge>}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className={BTN} onClick={() => onForget(d.tableName)} title="Remove from this list (the server table expires on its own after 24 h)">
                        <Trash2 className="h-3.5 w-3.5" />
                        Forget
                      </button>
                      <button type="button" className={BTN_PRIMARY} onClick={() => onUseDataset(d.tableName)}>
                        <Terminal className="h-3.5 w-3.5" />
                        Use in Analyzer
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
