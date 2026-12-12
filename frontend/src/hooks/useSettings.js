import { useCallback } from 'react';
import { usePersistedState } from './usePersistedState.js';

export const VIZ_MODES = ['auto', 'bar', 'line', 'area', 'pie', 'table'];
export const ROW_LIMITS = [25, 50, 100, 250, 500];
export const DEFAULT_SETTINGS = { defaultViz: 'auto', rowLimit: 500, showKpis: true, showSql: true };

function sanitize(value) {
  const v = value && typeof value === 'object' ? value : {};
  return {
    defaultViz: VIZ_MODES.includes(v.defaultViz) ? v.defaultViz : DEFAULT_SETTINGS.defaultViz,
    rowLimit: ROW_LIMITS.includes(v.rowLimit) ? v.rowLimit : DEFAULT_SETTINGS.rowLimit,
    showKpis: typeof v.showKpis === 'boolean' ? v.showKpis : DEFAULT_SETTINGS.showKpis,
    showSql: typeof v.showSql === 'boolean' ? v.showSql : DEFAULT_SETTINGS.showSql,
  };
}

export function useSettings() {
  const [settings, setSettings] = usePersistedState('queryforge.settings.v1', DEFAULT_SETTINGS, sanitize);
  const update = useCallback((patch) => setSettings((prev) => sanitize({ ...prev, ...patch })), [setSettings]);
  const reset = useCallback(() => setSettings(DEFAULT_SETTINGS), [setSettings]);
  return { settings, update, reset };
}
