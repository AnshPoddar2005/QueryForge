const raw = String(import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

// Only used for display on the Settings page; the real API calls live in api/datasetsApi.js and services/api.js.
export const API_BASE_LABEL = raw || 'same origin (relative /api/v1/...)';
