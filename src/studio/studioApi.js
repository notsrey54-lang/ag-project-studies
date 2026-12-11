function responseError(payload, fallback) {
  return typeof payload.error === 'string' ? payload.error : fallback;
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

