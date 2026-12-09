import { useEffect, useState } from 'react';
import { checkHealth } from '../services/api.js';

const POLL_MS = 15_000;

export function useHealth() {
  const [health, setHealth] = useState({ status: 'checking', latencyMs: null, tables: null });

  useEffect(() => {
    let cancelled = false;
    const ping = async () => {
      try {
        const r = await checkHealth();
        if (!cancelled) setHealth({ status: 'online', latencyMs: r.latencyMs, tables: r.tables });
      } catch {
        if (!cancelled) setHealth((h) => ({ ...h, status: 'offline', latencyMs: null }));
      }
    };
    ping();
    const id = setInterval(ping, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  return health;
}