import { useCallback } from 'react';
import { usePersistedState } from './usePersistedState.js';

const MAX = 30;

function sanitize(value) {
  return Array.isArray(value)
    ? value.filter((e) => e && typeof e.id === 'string' && typeof e.outcome === 'string').slice(0, MAX)
    : [];
}

/** Local log of guardrail outcomes (passed / blocked / failed) shown in the Security Center. */
export function useValidationLog() {
  const [items, setItems] = usePersistedState('queryforge.validation.v1', [], sanitize);

  const log = useCallback(
    (entry) => {
      setItems((prev) =>
        [{ id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, at: Date.now(), ...entry }, ...prev].slice(
          0,
          MAX,
        ),
      );
    },
    [setItems],
  );

  const clear = useCallback(() => setItems([]), [setItems]);

  return { items, log, clear };
}
