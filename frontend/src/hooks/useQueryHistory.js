import { useCallback, useEffect, useState } from 'react';

const KEY = 'nl2sql.history.v1';
const MAX_ENTRIES = 100;
const MAX_SNAPSHOTS = 15;

function extractTableRefs(sql, dataset) {
  const refs = new Set();
  if (dataset) refs.add(dataset);
  if (typeof sql === 'string' && sql.trim()) {
    const matches = sql.matchAll(/\b(?:from|join)\s+([a-zA-Z_][a-zA-Z0-9_]*)/gi);
    for (const m of matches) {
      if (m[1]) refs.add(m[1]);
    }
  }
  return [...refs];
}

function read() {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((e) => e && typeof e.question === 'string')
      .map((e) => ({
        ...e,
        queryId: e.queryId || e.id || `q_${e.at || Date.now()}`,
        status: e.status === 'failed' ? 'failed' : 'success',
        sql: typeof e.sql === 'string' ? e.sql : null,
        errorMessage: typeof e.errorMessage === 'string' ? e.errorMessage : null,
        tables: Array.isArray(e.tables) ? e.tables : extractTableRefs(e.sql, e.dataset),
      }))
      .slice(0, MAX_ENTRIES);
  } catch {
    return [];
  }
}

export function useQueryHistory() {
  const [items, setItems] = useState(read);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(items));
    } catch {
      // If storage quota is tight, strip cached result snapshots and retry
      try {
        const slim = items.map(({ resultSnapshot, ...rest }) => rest);
        localStorage.setItem(KEY, JSON.stringify(slim));
      } catch {
        /* ignore storage errors */
      }
    }
  }, [items]);

  const add = useCallback((entry) => {
    const at = entry.at ?? Date.now();
    const id = `${at}-${Math.random().toString(36).slice(2, 7)}`;
    const tables = extractTableRefs(entry.sql, entry.dataset);

    const record = {
      id,
      queryId: entry.queryId || id,
      question: String(entry.question ?? '').trim(),
      prompt: String(entry.prompt ?? entry.question ?? '').trim(),
      sql: entry.sql ?? null,
      status: entry.status === 'failed' ? 'failed' : 'success',
      ms: Number.isFinite(entry.ms) ? entry.ms : null,
      at,
      dataset: entry.dataset ?? null,
      tables,
      chartType: entry.chartType ?? null,
      rows: Number.isFinite(entry.rows) ? entry.rows : 0,
      cacheHit: Boolean(entry.cacheHit),
      errorMessage: entry.errorMessage ?? null,
      resultSnapshot: entry.resultSnapshot ?? null,
    };

    setItems((prev) => {
      const next = [record, ...prev].slice(0, MAX_ENTRIES);
      // Keep heavy resultSnapshot only on the newest MAX_SNAPSHOTS entries
      return next.map((item, idx) =>
        idx < MAX_SNAPSHOTS ? item : { ...item, resultSnapshot: null },
      );
    });
  }, []);

  const remove = useCallback((id) => setItems((prev) => prev.filter((i) => i.id !== id)), []);
  const clear = useCallback(() => setItems([]), []);

  return { items, add, remove, clear };
}