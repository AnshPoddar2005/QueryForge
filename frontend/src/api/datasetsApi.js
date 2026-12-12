// API client for CSV datasets and the schema endpoint.
// If your existing code reads the backend URL from a different env variable, change API_BASE only.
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
