const CURRENCY_HINT = /(revenue|sales|spend|spent|amount|price|cost|profit|income|margin|aov|value|worth|gmv)/i;
const COUNT_HINT = /(count|qty|quantity|number|num_|total_orders|orders$|items$|units|customers$)/i;
const ID_KEY = /(^id$|_id$)/i;
const AVG_HINT = /(avg|average|mean|rate|ratio|pct|percent|share|aov)/i;

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const usdCompact = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
});
const plain = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const plainCompact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

export const isCurrencyKey = (key) => Boolean(key) && !COUNT_HINT.test(key) && CURRENCY_HINT.test(key);

export function formatValue(n, currency = false, compact = false) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '\u2014';
  if (currency) return (compact ? usdCompact : usd).format(n);
  return (compact ? plainCompact : plain).format(n);
}

export function formatCell(key, value) {
  if (value == null) return '\u2014';
  if (typeof value === 'number') return formatValue(value, isCurrencyKey(key));
  return String(value);
}

export function humanize(key) {
  if (!key) return '';
  return String(key)
    .replace(/[_\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function timeAgo(ts) {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 10) return 'just now';
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

/* ------------------------------------------------------------------ column analysis */

export function detectColumns(rows) {
  if (!rows?.length) return [];
  return Object.keys(rows[0]).map((key) => {
    const values = rows.map((r) => r[key]).filter((v) => v != null);
    const numeric = values.length > 0 && values.every((v) => typeof v === 'number' && Number.isFinite(v));
    return { key, numeric };
  });
}

export function resolveAxes(data) {
  const cols = detectColumns(data.rows);
  const numeric = cols.filter((c) => c.numeric);
  const categorical = cols.filter((c) => !c.numeric);
  const byName = (k) => cols.find((c) => c.key.toLowerCase() === String(k ?? '').toLowerCase());

  let yCol = byName(data.yAxisKey);
  if (!yCol?.numeric) yCol = numeric.find((c) => !ID_KEY.test(c.key)) ?? numeric[0];

  let xCol = byName(data.xAxisKey);
  if (!xCol || xCol.key === yCol?.key) {
    xCol = categorical[0] ?? cols.find((c) => c.key !== yCol?.key) ?? cols[0];
  }
  return { cols, numeric, categorical, xKey: xCol?.key, yKey: yCol?.key };
}

/** Primary metric shown in the KPI strip. */
export function summarize(data) {
  const { yKey } = resolveAxes(data);
  if (!yKey) return null;
  const values = data.rows.map((r) => r[yKey]).filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (!values.length) return null;
  const sum = values.reduce((a, b) => a + b, 0);
  const single = data.rows.length === 1;
  const avgLike = AVG_HINT.test(yKey);
  const aggregate = single ? 'value' : avgLike ? 'avg' : 'sum';
  return {
    key: yKey,
    aggregate,
    value: aggregate === 'avg' ? sum / values.length : sum,
    label: aggregate === 'sum' ? `Total ${humanize(yKey)}` : aggregate === 'avg' ? `Avg ${humanize(yKey)}` : humanize(yKey),
    currency: isCurrencyKey(yKey),
  };
}

const label = (v) => (v == null ? '\u2014' : String(v));
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * Turns result rows into chart data. When the rows contain a second categorical column
 * (e.g. month + category + revenue) they are pivoted into one series per category.
 */
export function buildChartModel(data, maxSeries = 8) {
  const { xKey, yKey, categorical } = resolveAxes(data);
  const rows = data.rows;
  const seriesKey = categorical.find((c) => c.key !== xKey)?.key;
  const distinctX = new Set(rows.map((r) => label(r[xKey])));

  if (!seriesKey || distinctX.size >= rows.length) {
    return {
      xKey,
      yKey,
      pivoted: false,
      series: [yKey],
      data: rows.map((r) => ({ ...r, [xKey]: label(r[xKey]) })),
    };
  }

  const totals = new Map();
  rows.forEach((r) => {
    const s = label(r[seriesKey]);
    totals.set(s, (totals.get(s) ?? 0) + (Number(r[yKey]) || 0));
  });
  const ranked = [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const hasOther = ranked.length > maxSeries;
  const keep = ranked.slice(0, hasOther ? maxSeries - 1 : maxSeries);
  const keepSet = new Set(keep);
  const series = hasOther ? [...keep, 'Other'] : keep;

  const order = [];
  const byX = new Map();
  rows.forEach((r) => {
    const x = label(r[xKey]);
    if (!byX.has(x)) {
      byX.set(x, { [xKey]: x });
      order.push(x);
    }
    const s = keepSet.has(label(r[seriesKey])) ? label(r[seriesKey]) : 'Other';
    const row = byX.get(x);
    row[s] = (row[s] ?? 0) + (Number(r[yKey]) || 0);
  });

  return {
    xKey,
    yKey,
    pivoted: true,
    seriesKey,
    series,
    data: order.map((x) => {
      const row = byX.get(x);
      series.forEach((s) => {
        row[s] = round2(row[s] ?? 0);
      });
      return row;
    }),
  };
}

export function buildPieModel(data, maxSlices = 8) {
  const { xKey, yKey } = resolveAxes(data);
  const totals = new Map();
  data.rows.forEach((r) => {
    const name = label(r[xKey]);
    totals.set(name, (totals.get(name) ?? 0) + (Number(r[yKey]) || 0));
  });
  const sorted = [...totals.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const head = sorted.slice(0, maxSlices);
  const rest = sorted.slice(maxSlices).reduce((a, [, v]) => a + v, 0);
  const slices = head.map(([name, value]) => ({ name, value: round2(value) }));
  if (rest > 0) slices.push({ name: 'Other', value: round2(rest) });
  return slices;
}

/* ------------------------------------------------------------------ CSV */

export function toCsv(rows) {
  if (!rows?.length) return '';
  const cols = Object.keys(rows[0]);
  const esc = (v) => {
    if (v == null) return '';
    let s = String(v);
    if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = `'${s}`; // neutralise spreadsheet formulas
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.map(esc).join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\r\n');
}

export function downloadCsv(rows, name = 'query-results') {
  const blob = new Blob([`\uFEFF${toCsv(rows)}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function slugify(text) {
  return (
    String(text)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'query-results'
  );
}