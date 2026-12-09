import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { formatCell, humanize } from '../lib/format.js';

const PAGE_SIZE = 10;

export default function DataTable({ rows }) {
  const columns = useMemo(() => (rows.length ? Object.keys(rows[0]) : []), [rows]);
  const numeric = useMemo(
    () =>
      Object.fromEntries(
        columns.map((c) => [c, rows.every((r) => r[c] == null || typeof r[c] === 'number')]),
      ),
    [rows, columns],
  );

  const [query, setQuery] = useState('');
  const [sort, setSort] = useState({ key: null, dir: 'asc' });
  const [page, setPage] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => columns.some((c) => String(r[c] ?? '').toLowerCase().includes(q)));
  }, [rows, columns, query]);

  const sorted = useMemo(() => {
    if (!sort.key) return filtered;
    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const va = a[sort.key];
      const vb = b[sort.key];
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
      return String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: 'base' }) * dir;
    });
  }, [filtered, sort]);

  const pages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const slice = sorted.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);
  const from = sorted.length ? current * PAGE_SIZE + 1 : 0;
  const to = Math.min(sorted.length, (current + 1) * PAGE_SIZE);

  const toggleSort = (key) => {
    setPage(0);
    setSort((s) => {
      if (s.key !== key) return { key, dir: 'asc' };
      if (s.dir === 'asc') return { key, dir: 'desc' };
      return { key: null, dir: 'asc' };
    });
  };

  return (
    <div>
      <div className="mb-3 flex items-center gap-3">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
            placeholder={'Search results\u2026'}
            aria-label="Search results"
            className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-2 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/50 focus:outline-none focus:ring-2 focus:ring-cyan-400/20"
          />
        </div>
        <span className="ml-auto font-mono text-xs text-slate-500">
          {filtered.length === rows.length ? `${rows.length} rows` : `${filtered.length} of ${rows.length} rows`}
        </span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-white/[0.07]">
        <table className="w-full min-w-max border-collapse text-sm">
          <thead>
            <tr className="bg-white/[0.04]">
              {columns.map((c) => {
                const active = sort.key === c;
                const Icon = !active ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown;
                return (
                  <th
                    key={c}
                    scope="col"
                    aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                    className={`whitespace-nowrap px-4 py-2.5 ${numeric[c] ? 'text-right' : 'text-left'}`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort(c)}
                      className={`inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-wider transition hover:text-white focus:outline-none focus-visible:text-cyan-300 ${
                        active ? 'text-cyan-300' : 'text-slate-400'
                      }`}
                    >
                      {humanize(c)}
                      <Icon className={`h-3 w-3 ${active ? '' : 'opacity-50'}`} />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {slice.map((r, i) => (
              <tr key={i} className="border-t border-white/[0.05] transition hover:bg-white/[0.03]">
                {columns.map((c) => (
                  <td
                    key={c}
                    className={`whitespace-nowrap px-4 py-2.5 ${
                      numeric[c] ? 'text-right font-mono tabular-nums text-slate-100' : 'text-slate-300'
                    }`}
                  >
                    {formatCell(c, r[c])}
                  </td>
                ))}
              </tr>
            ))}
            {slice.length === 0 && (
              <tr>
                <td colSpan={columns.length || 1} className="px-4 py-10 text-center text-slate-500">
                  No rows match &ldquo;{query}&rdquo;.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
        <span className="font-mono">
          {from}&ndash;{to} of {sorted.length}
        </span>
        <div className="flex items-center gap-1.5">
          <button type="button" className="btn !px-2 !py-1.5" onClick={() => setPage(Math.max(0, current - 1))} disabled={current === 0} aria-label="Previous page">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="px-1 font-mono">
            {current + 1} / {pages}
          </span>
          <button type="button" className="btn !px-2 !py-1.5" onClick={() => setPage(Math.min(pages - 1, current + 1))} disabled={current >= pages - 1} aria-label="Next page">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}