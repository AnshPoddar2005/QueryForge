import { useMemo, useState } from 'react';
import { Key, Link2, Loader2, Network, RefreshCw, Search, Terminal } from 'lucide-react';
import { BTN, BTN_PRIMARY, Badge, CARD, EmptyPanel, INPUT, PageHeader } from '../shell/ui.jsx';

export default function SchemaPage({ schema, onRefresh, onQueryTable, loading }) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const tables = schema.tables;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tables;
    return tables.filter((t) => t.name.toLowerCase().includes(q) || t.columns.some((c) => c.name.toLowerCase().includes(q)));
  }, [tables, search]);

  const current = tables.find((t) => t.name === selected) ?? filtered[0] ?? null;
  const busy = schema.status === 'loading' || schema.status === 'refreshing';

  return (
    <div>
      <PageHeader
        icon={Network}
        title="Schema Explorer"
        subtitle="Browse every table the AI can query: columns, data types and relationships."
        actions={
          <button type="button" className={BTN} onClick={onRefresh} disabled={busy}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Refresh
          </button>
        }
      />

      {schema.status === 'error' && tables.length === 0 ? (
        <EmptyPanel
          icon={Network}
          title="Could not load the schema"
          action={
            <button type="button" className={BTN_PRIMARY} onClick={onRefresh}>
              Try again
            </button>
          }
        >
          {schema.error}
        </EmptyPanel>
      ) : schema.status === 'loading' && tables.length === 0 ? (
        <div className="flex items-center gap-2 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading schema...
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <section className={`${CARD} lg:col-span-1`}>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tables or columns"
                aria-label="Search tables or columns"
                className={`${INPUT} !pl-9`}
              />
            </div>
            <ul className="mt-4 max-h-[60vh] space-y-1 overflow-y-auto pr-1">
              {filtered.length === 0 && <li className="px-2 py-3 text-sm text-slate-500">No matching tables.</li>}
              {filtered.map((t) => {
                const active = current && current.name === t.name;
                return (
                  <li key={t.name}>
                    <button
                      type="button"
                      onClick={() => setSelected(t.name)}
                      aria-current={active ? 'true' : undefined}
                      className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
                        active
                          ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                          : 'border-transparent text-slate-300 hover:bg-slate-800/60 hover:text-white'
                      }`}
                    >
                      <span className="min-w-0 flex-1 truncate font-mono text-xs">{t.name}</span>
                      {t.uploaded && <Badge tone="emerald">csv</Badge>}
                      <span className="font-mono text-[11px] text-slate-500">{t.columns.length}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className={`${CARD} lg:col-span-2`}>
            {!current ? (
              <div className="text-sm text-slate-500">Select a table to see its columns.</div>
            ) : (
              <div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate font-mono text-base font-semibold text-white">{current.name}</h2>
                      {current.uploaded ? <Badge tone="emerald">uploaded CSV</Badge> : <Badge tone="cyan">built-in</Badge>}
                    </div>
                    <div className="mt-1 text-xs text-slate-400">{current.columns.length} columns</div>
                  </div>
                  <button type="button" className={`${BTN_PRIMARY} ml-auto`} disabled={loading} onClick={() => onQueryTable(current)}>
                    <Terminal className="h-3.5 w-3.5" />
                    Query this table
                  </button>
                </div>

                <div className="mt-4 overflow-x-auto rounded-xl border border-slate-800/80">
                  <table className="min-w-full text-left text-sm">
                    <thead className="bg-slate-950/60 font-mono text-[11px] uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-2 font-medium">Column</th>
                        <th className="px-4 py-2 font-medium">Type</th>
                        <th className="px-4 py-2 font-medium">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {current.columns.map((c) => (
                        <tr key={c.name} className="hover:bg-slate-800/30">
                          <td className="px-4 py-2 font-mono text-xs text-slate-100">{c.name}</td>
                          <td className="px-4 py-2 font-mono text-xs text-cyan-300">{c.type}</td>
                          <td className="px-4 py-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {c.primaryKey && (
                                <Badge tone="amber">
                                  <Key className="h-3 w-3" />
                                  PK
                                </Badge>
                              )}
                              {c.references && (
                                <Badge tone="cyan">
                                  <Link2 className="h-3 w-3" />
                                  {c.references}
                                </Badge>
                              )}
                              {!c.nullable && <Badge>NOT NULL</Badge>}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
