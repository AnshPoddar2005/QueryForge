import { useCallback, useEffect, useState } from 'react';

const KEY = 'nl2sql.history.v1';
const MAX = 15;

function read() {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((e) => e && typeof e.question === 'string').slice(0, MAX) : [];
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
      /* storage unavailable (private mode / quota): history simply is not persisted */
    }
  }, [items]);

  const add = useCallback((entry) => {
    const key = entry.question.trim().toLowerCase();
    setItems((prev) =>
      [
        { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, at: Date.now(), ...entry },
        ...prev.filter((p) => p.question.trim().toLowerCase() !== key),
      ].slice(0, MAX),
    );
  }, []);

  const remove = useCallback((id) => setItems((prev) => prev.filter((p) => p.id !== id)), []);
  const clear = useCallback(() => setItems([]), []);

  return { items, add, remove, clear };
}