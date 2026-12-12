function matchCase(sample, word) {
  if (sample === sample.toUpperCase() && sample !== sample.toLowerCase()) return word.toUpperCase();
  if (sample.length > 1 && sample[0] === sample[0].toUpperCase() && sample.slice(1) === sample.slice(1).toLowerCase()) {
    return word[0].toUpperCase() + word.slice(1);
  }
  return word;
}

/**
 * Applies the Settings page preferences to a query result before it is shown in VisualizationCard:
 *  - rowLimit: only the first N rows are displayed
 *  - defaultViz: overrides the chart type chosen by the backend (keeps its letter case)
 * KpiStrip and SqlDrawer always receive the untouched result.
 */
export function applyDisplaySettings(data, settings) {
  if (!data) return data;
  let next = data;
  const rows = Array.isArray(data.rows) ? data.rows : [];
  if (rows.length > settings.rowLimit) {
    next = { ...next, rows: rows.slice(0, settings.rowLimit) };
  }
  if (settings.defaultViz !== 'auto' && typeof data.chartType === 'string' && data.chartType) {
    next = { ...next, chartType: matchCase(data.chartType, settings.defaultViz) };
  }
  return next;
}
