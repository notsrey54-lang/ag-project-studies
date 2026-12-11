import { supabaseHeaders, getSupabaseConfig } from '../lib/supabaseClient';

function responseError(payload, fallback) {
  return typeof payload.error === 'string' ? payload.error : fallback;
}

export async function officeRequest(action, { bytes, title, format, ticket, signal } = {}) {
  const url = new URL('/functions/v1/studio-office', getSupabaseConfig().url);
  url.searchParams.set('action', action);
  if (format) url.searchParams.set('format', format);
  if (ticket) url.searchParams.set('ticket', ticket);
  const headers = supabaseHeaders();
  if (bytes) {
    headers['Content-Type'] = 'application/octet-stream';
    headers['X-Office-Name'] = title.normalize('NFKD').replace(/[^\x20-\x7e]/g, '_');
  }
  const response = await fetch(url, {
    headers, method: bytes || action === 'delete' ? 'POST' : 'GET',
    body: bytes, signal, cache: 'no-store',
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(responseError(result, 'ONLYOFFICE could not complete this request.'));
  return result;
}

export async function canvaRequest(action, fields = {}, signal) {
  const endpoint = '/.netlify/functions/canva';
  const url = action === 'logout' ? `${endpoint}?action=logout` : endpoint;
  const response = await fetch(url, action === 'status' ? { signal } : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...fields, action }), signal,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(responseError(result, 'Canva could not complete this request.'));
  return result;
}

export function saveOfficeFile(bytes, filename) {
  const url = URL.createObjectURL(new Blob([bytes]));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
