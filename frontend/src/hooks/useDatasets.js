import { useCallback, useMemo } from 'react';
import { usePersistedState } from './usePersistedState.js';

const TTL_MS = 24 * 60 * 60 * 1000; // the backend drops uploaded tables after 24 h

function sanitizeList(value) {
  if (!Array.isArray(value)) return [];
  const now = Date.now();
  return value.filter(
    (d) =>
      d &&
      typeof d.tableName === 'string' &&
      /^csv_[a-z0-9_]+$/.test(d.tableName) &&
      now - (d.uploadedAt ?? 0) < TTL_MS,
  );
}

/**
 * Uploaded CSV datasets known to this browser plus the active one.
 * An entry looks like { tableName, rowCount, columns, suggestedPrompts, uploadedAt }.
 * activeName === null means "use the default PostgreSQL dataset".
 */
export function useDatasets() {
  const [items, setItems] = usePersistedState('queryforge.datasets.v1', [], sanitizeList);
  const [activeName, setActiveName] = usePersistedState('queryforge.activeDataset.v1', null, (v) =>
    typeof v === 'string' ? v : null,
  );

  const activeDataset = useMemo(
    () => items.find((d) => d.tableName === activeName) ?? null,
    [items, activeName],
  );

  const upsert = useCallback(
    (dataset, { activate = true } = {}) => {
      if (!dataset || typeof dataset.tableName !== 'string') return;
      const entry = {
        tableName: dataset.tableName,
        rowCount: dataset.rowCount ?? null,
        columns: Array.isArray(dataset.columns) ? dataset.columns : [],
        suggestedPrompts: Array.isArray(dataset.suggestedPrompts) ? dataset.suggestedPrompts : [],
        uploadedAt: dataset.uploadedAt ?? Date.now(),
      };
      setItems((prev) => [entry, ...prev.filter((d) => d.tableName !== entry.tableName)]);
      if (activate) setActiveName(entry.tableName);
    },
    [setItems, setActiveName],
  );

  const activate = useCallback((name) => setActiveName(name ?? null), [setActiveName]);

  const remove = useCallback(
    (name) => {
      setItems((prev) => prev.filter((d) => d.tableName !== name));
      setActiveName((cur) => (cur === name ? null : cur));
    },
    [setItems, setActiveName],
  );

  const clearAll = useCallback(() => {
    setItems([]);
    setActiveName(null);
  }, [setItems, setActiveName]);

  return { items, activeName, activeDataset, upsert, activate, remove, clearAll };
}
