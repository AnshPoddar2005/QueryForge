import { useCallback, useRef, useState } from 'react';
import { ApiError, runQuery } from '../services/api.js';

export function useAnalytics() {
  const [state, setState] = useState({ status: 'idle', data: null, error: null });
  const latest = useRef(0);

  const run = useCallback(async (question) => {
    const id = ++latest.current;
    setState({ status: 'loading', data: null, error: null });
    try {
      const data = await runQuery(question);
      if (id !== latest.current) return null;
      setState({ status: 'success', data: { ...data, rows: data.rows ?? [] }, error: null });
      return data;
    } catch (e) {
      if (id !== latest.current) return null;
      const error =
        e instanceof ApiError
          ? e
          : new ApiError({ kind: 'server', title: 'Unexpected error', detail: e?.message ?? 'Something went wrong.' });
      setState({ status: 'error', data: null, error });
      return null;
    }
  }, []);

  const dismiss = useCallback(() => {
    setState((s) => (s.status === 'error' ? { status: 'idle', data: null, error: null } : s));

  const restore = useCallback((data) => {
    if (data) setState({ status: 'success', data, error: null });
  }, []);
  }, []);

    const restore = useCallback((data) => { if (data) setState({ status: 'success', data, error: null }); }, []);

  return {  state, run, dismiss, restore , restore };
}