import { useMemo, useState } from 'react';
import { Bookmark, Check, Pencil, Play, Search, Trash2, X } from 'lucide-react';
import { timeAgo } from '../lib/format.js';
import { BTN, BTN_PRIMARY, Badge, ConfirmButton, EmptyPanel, INPUT, PageHeader } from '../shell/ui.jsx';

export default function SavedPage({ saved, datasets, onRun, loading }) {
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState('');
  const items = saved.items;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) => i.name.toLowerCase().includes(q) || i.prompt.toLowerCase().includes(q) || (i.dataset ?? '').toLowerCase().includes(q),
    );
  }, [items, search]);

  const startEdit = (item) => {
    setEditingId(item.id);
    setDraft(item.name);
  };
  const commitEdit = () => {
    if (editingId) saved.rename(editingId, draft);
    setEditingId(null);
  };

  return (
    <div>
      <PageHeader
        icon={Bookmark}
        title="Saved Queries"
        subtitle="Bookmarked prompts stored in this browser. Run them again with one click."
        actions={
          <ConfirmButton icon={Trash2} onConfirm={saved.clear} disabled={items.length === 0}>
            Delete all
          </ConfirmButton>
        }
      />

      {items.length === 0 ? (
        <EmptyPanel icon={Bookmark} title="Nothing saved yet">
          Use Save Query on the Query Analyzer or Query History page to bookmark a prompt.
        </EmptyPanel>
      ) : (
        <>
          <div className="relative mb-4 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search saved queries"
              aria-label="Search saved queries"
              className={`${INPUT} !pl-9`}
            />
          </div>

          {filtered.length === 0 ? (
            <EmptyPanel icon={Search} title="No matching saved queries" />
          ) : (
            <ul className="space-y-2.5">
              {filtered.map((item) => {
                const known = !item.dataset || datasets.some((d) => d.tableName === item.dataset);
                const editing = editingId === item.id;
                return (
                  <li key={item.id} className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-4">
                    <div className="flex flex-wrap items-start gap-3">
                      <div className="min-w-0 flex-1">
                        {editing ? (
                          <div className="flex items-center gap-2">
                            <input
                              autoFocus
                              value={draft}
                              maxLength={80}
                              onChange={(e) => setDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitEdit();
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                              aria-label="Query name"
                              className={INPUT}
                            />
                            <button type="button" className={`${BTN} !px-2`} onClick={commitEdit} aria-label="Save name">
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                            </button>
                            <button type="button" className={`${BTN} !px-2`} onClick={() => setEditingId(null)} aria-label="Cancel rename">
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <div className="truncate text-sm font-semibold text-slate-100">{item.name}</div>
                            <button
                              type="button"
                              onClick={() => startEdit(item)}
                              aria-label="Rename"
                              className="rounded-md p-1 text-slate-500 transition hover:bg-slate-800 hover:text-slate-200"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                        <div className="mt-1 text-sm text-slate-400">{item.prompt}</div>
                        <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-500">
                          <Badge tone={item.dataset ? 'emerald' : 'slate'}>{item.dataset ?? 'default dataset'}</Badge>
                          {!known && <Badge tone="amber">dataset expired</Badge>}
                          <span>saved {timeAgo(item.createdAt)}</span>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className={`${BTN} !px-2`} onClick={() => saved.remove(item.id)} aria-label="Delete saved query">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          className={BTN_PRIMARY}
                          disabled={loading || !known}
                          title={known ? 'Run in the Query Analyzer' : 'The CSV dataset for this query has expired'}
                          onClick={() => onRun(item.prompt, item.dataset ?? null)}
                        >
                          <Play className="h-3.5 w-3.5" />
                          Run in Analyzer
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
