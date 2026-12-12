// API client for CSV datasets and the schema endpoint.
const API_BASE = String(import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/** POST /api/v1/datasets/upload -> { tableName, rowCount, columns, suggestedPrompts } */
export async function uploadCsv(file) {
  const body = new FormData();
  body.append('file', file);

  let response;
  try {
    response = await fetch(`${API_BASE}/api/v1/datasets/upload`, { method: 'POST', body });
  } catch {
    throw new Error('Could not reach the server. Please try again.');
  }

  const payload = await readJson(response);
  if (!response.ok) {
    throw new Error(payload?.detail || payload?.message || payload?.title || `Upload failed (HTTP ${response.status}).`);
  }
  return payload;
}

/** GET /api/v1/analytics/schema -> { tables: [...] } */
export async function fetchSchema() {
  const response = await fetch(`${API_BASE}/api/v1/analytics/schema`);
  if (!response.ok) {
    throw new Error(`Schema request failed (HTTP ${response.status}).`);
  }
  return response.json();
}

/** Preview up to 10 rows from a built-in or uploaded table using the read-only query endpoint */
export async function previewDatasetRows(tableName, isUploaded = false, limit = 10) {
  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 100);
  const question = isUploaded
    ? `[[dataset:${tableName}]] Show the first ${safeLimit} rows`
    : `Show the first ${safeLimit} rows of the ${tableName} table`;

  const response = await fetch(`${API_BASE}/api/v1/analytics/query`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question }),
  });

  const payload = await readJson(response);
  if (!response.ok) {
    throw new Error(payload?.detail || payload?.message || `Preview failed (HTTP ${response.status}).`);
  }
  return {
    rows: Array.isArray(payload?.rows) ? payload.rows : [],
    columns: Array.isArray(payload?.columns) ? payload.columns : null,
    sql: payload?.sql || null,
    ms: payload?.executionTimeMs ?? null,
  };
}

/** Best-effort DELETE /api/v1/datasets/:tableName (falls back cleanly if backend relies on 24h TTL) */
export async function deleteUploadedDataset(tableName) {
  try {
    const response = await fetch(`${API_BASE}/api/v1/datasets/${encodeURIComponent(tableName)}`, {
      method: 'DELETE',
    });
    return response.ok || response.status === 404 || response.status === 405;
  } catch {
    return false;
  }
}