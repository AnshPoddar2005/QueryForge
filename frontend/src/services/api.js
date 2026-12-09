// Relative URLs by default: Vite proxies /api to the Spring Boot backend (see vite.config.js).
// Set VITE_API_BASE_URL (e.g. https://api.example.com) to talk to a deployed backend directly.
const BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

const QUERY_TIMEOUT_MS = 120_000;
const HEALTH_TIMEOUT_MS = 4_000;

const BLOCK_HINT = /(blocked|guardrail|unsafe|jsqlparser|not allowed|forbidden|allow-list|only select|violation)/i;
const TIMEOUT_HINT = /(timeout|timed out)/i;
const DESTRUCTIVE_PROMPT = /\b(drop|delete|truncate|alter|insert|update|grant|revoke|create\s+table)\b/i;

export class ApiError extends Error {
  constructor({ kind, status = 0, title, detail }) {
    super(detail || title);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
    this.title = title;
    this.detail = detail;
  }
}

function toApiError(status, body, question) {
  const detail = body?.detail || body?.message || null;
  const haystack = [body?.title, detail, body?.type, body?.error].filter(Boolean).join(' ');

  if (status >= 500 && body == null) {
    return new ApiError({
      kind: 'network',
      status,
      title: 'Backend unreachable',
      detail: 'The frontend could not get a response from the Spring Boot API.',
    });
  }
  if (status === 429) {
    return new ApiError({
      kind: 'rate_limited',
      status,
      title: 'Slow down a little',
      detail: detail || 'Too many AI queries in a short time. Please wait a moment and try again.',
    });
  }
  if (status === 403 || BLOCK_HINT.test(haystack)) {
    return new ApiError({ kind: 'blocked', status, title: 'Blocked by the SQL guardrail', detail });
  }
  if (status === 400) {
    return new ApiError({
      kind: 'invalid',
      status,
      title: 'That question could not be processed',
      detail: detail || 'Please check the question and try again.',
    });
  }
  if (status === 502 || status === 504 || TIMEOUT_HINT.test(haystack)) {
    return new ApiError({
      kind: 'llm',
      status,
      title: 'The AI model did not respond properly',
      detail: detail || 'The language model failed or returned unusable output. Trying again usually helps.',
    });
  }
  if (status === 422) {
    return new ApiError({
      kind: 'sql_failed',
      status,
      title: 'The generated SQL could not be executed',
      detail: detail || 'The database rejected the query, even after automatic repair attempts. Try rephrasing.',
    });
  }
  if (status === 500 && !detail && DESTRUCTIVE_PROMPT.test(question ?? '')) {
    // Backend currently replies with a bare 500 for guardrail violations; infer from the prompt.
    return new ApiError({ kind: 'blocked', status, title: 'Blocked by the SQL guardrail', detail: null });
  }
  return new ApiError({
    kind: 'server',
    status,
    title: 'The server hit an unexpected error',
    detail: detail || `The API responded with HTTP ${status}. Check the backend logs for details.`,
  });
}

async function request(path, { method = 'GET', body, timeoutMs = 30_000, question } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new ApiError({
        kind: 'timeout',
        title: 'The request timed out',
        detail: 'The backend took too long to answer. A local model may still be loading; try again in a moment.',
      });
    }
    throw new ApiError({
      kind: 'network',
      title: 'Backend unreachable',
      detail: 'The frontend could not reach the Spring Boot API.',
    });
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!res.ok) throw toApiError(res.status, json, question);
  return json;
}

export const runQuery = (question) =>
  request('/api/v1/analytics/query', {
    method: 'POST',
    body: { question },
    timeoutMs: QUERY_TIMEOUT_MS,
    question,
  });

export const fetchSchema = () => request('/api/v1/analytics/schema');

/** Health = can we fetch the schema? (also reports latency and table count for the header badge). */
export async function checkHealth() {
  const started = performance.now();
  const schema = await request('/api/v1/analytics/schema', { timeoutMs: HEALTH_TIMEOUT_MS });
  return {
    latencyMs: Math.round(performance.now() - started),
    tables: schema?.tables?.length ?? null,
  };
}