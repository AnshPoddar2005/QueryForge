import { useEffect, useState } from 'react';

/** useState backed by localStorage. `sanitize` validates whatever was stored. */
export function usePersistedState(key, initialValue, sanitize) {
  const [value, setValue] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return initialValue;
      const parsed = JSON.parse(raw);
      return sanitize ? sanitize(parsed) : parsed;
    } catch {
      return initialValue;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage unavailable (private mode / quota): the value is simply not persisted */
    }
  }, [key, value]);

  return [value, setValue];
}
