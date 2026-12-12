import { useCallback } from 'react';
import { usePersistedState } from './usePersistedState.js';

const MAX = 100;

function sanitize(value) {
  return Array.isArray(value)
    ? value.filter((e) => e && typeof e.id === 'string' && typeof e.prompt === 'string').slice(0, MAX)
    : [];
}

const norm = (s) => String(s ?? '').trim().toLowerCase();

export function useSavedQueries() {
  const [items, setItems] = usePersistedState('queryforge.saved.v1', [], sanitize);

  const isSaved = useCallback(
    (prompt, dataset = null) =>
      items.some((i) => norm(i.prompt) === norm(prompt) && (i.dataset ?? null) === (dataset ?? null)),
    [items],
  );

  const save = useCallback(
    ({ name, prompt, dataset = null }) => {
      const text = String(prompt ?? '').trim();
      if (!text) return;
      setItems((prev) => {
        if (prev.some((i) => norm(i.prompt) === norm(text) && (i.dataset ?? null) === (dataset ?? null))) return prev;
        const label = String(name ?? '').trim() || text.slice(0, 60);
        return [
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: label,
            prompt: text,
            dataset: dataset ?? null,
            createdAt: Date.now(),
          },
          ...prev,
        ].slice(0, MAX);
      });
    },
    [setItems],
  );

  const rename = useCallback(
    (id, name) => {
      const label = String(name ?? '').trim();
      if (!label) return;
      setItems((prev) => prev.map((i) => (i.id === id ? { ...i, name: label.slice(0, 80) } : i)));
    },
    [setItems],
  );

  const remove = useCallback((id) => setItems((prev) => prev.filter((i) => i.id !== id)), [setItems]);
  const clear = useCallback(() => setItems([]), [setItems]);

  return { items, isSaved, save, rename, remove, clear };
}
