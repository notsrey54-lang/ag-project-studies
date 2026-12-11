import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const endpoint = '/.netlify/functions/canva';
const appOrigin = 'https://ag-study-studioo.netlify.app';
const canvaApi = 'https://api.canva.com/rest/v1';
const oauthCookie = '__Host-ag_canva_pkce';
const sessionCookies = ['__Host-ag_canva_a', '__Host-ag_canva_b'];
const scopes = ['design:meta:read', 'design:content:read', 'design:content:write', 'brandtemplate:content:read'];
const headersFor = () => new Headers({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'Content-Type': 'application/json' });
const cookie = (name, value, maxAge) => `${name}=${value}; Max-Age=${maxAge}; Path=/; Secure; HttpOnly; SameSite=Lax`;
const idPattern = /^[a-zA-Z0-9_-]{1,120}$/;
const displayUrl = `${appOrigin}/?studio=canva`;

function readCookies(request) {
  return Object.fromEntries((request.headers.get('cookie') || '').split(';').map((entry) => entry.trim().split('=', 2)));
}

function configuration() {
  const { CANVA_CLIENT_ID: id, CANVA_CLIENT_SECRET: secret, CANVA_SESSION_SECRET: encryption } = process.env;
  if (!id || !secret || !encryption || encryption.length < 32) return null;
  return { id, secret, key: createHash('sha256').update(encryption).digest() };
}

function seal(key, purpose, value) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(Buffer.from(purpose));
  const body = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), body]).toString('base64url');
}

function open(key, purpose, value) {
  if (!value || value.length > 7500) return null;
  try {
    const wire = Buffer.from(value, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', key, wire.subarray(0, 12));
    decipher.setAAD(Buffer.from(purpose));
    decipher.setAuthTag(wire.subarray(12, 28));
    const parsed = JSON.parse(Buffer.concat([decipher.update(wire.subarray(28)), decipher.final()]));
    return parsed.expires > Date.now() ? parsed : null;
  } catch {
    return null;
  }
}

function json(body, status = 200, cookies = []) {
  const headers = headersFor();
  for (const value of cookies) headers.append('Set-Cookie', value);
  return new Response(JSON.stringify(body), { status, headers });
}

function redirect(url, cookies = []) {
  const headers = headersFor();
  headers.set('Location', url);
  for (const value of cookies) headers.append('Set-Cookie', value);
  return new Response(null, { status: 303, headers });
}

function authorize(config) {
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  const authorization = new URL('https://www.canva.com/api/oauth/authorize');
  authorization.search = new URLSearchParams({
    client_id: config.id, response_type: 'code', state, scope: scopes.join(' '),
    code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    redirect_uri: `${appOrigin}${endpoint}?action=callback`,
  });
  const data = seal(config.key, 'pkce', { state, verifier, expires: Date.now() + 600_000 });
  return redirect(authorization, [cookie(oauthCookie, data, 600)]);
}

async function callback(config, cookies, url) {
  const clear = cookie(oauthCookie, '', 0);
  const attempt = open(config.key, 'pkce', cookies[oauthCookie]);
  const code = url.searchParams.get('code');
  const provided = Buffer.from(url.searchParams.get('state') || '');
  const expected = Buffer.from(attempt?.state || '');
  if (!attempt || !code || code.length > 4096 || provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return redirect(`${displayUrl}&canva=cancelled`, [clear]);
  }
  const response = await fetch(`${canvaApi}/oauth/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${config.id}:${config.secret}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code', code, code_verifier: attempt.verifier,
      redirect_uri: `${appOrigin}${endpoint}?action=callback`,
    }),
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || typeof data.access_token !== 'string' || !Number.isFinite(data.expires_in)) {
    return redirect(`${displayUrl}&canva=failed`, [clear]);
  }
  const duration = Math.max(60, Math.min(data.expires_in, 14_400));
  const encrypted = seal(config.key, 'session', { token: data.access_token, expires: Date.now() + duration * 1000 });
  if (encrypted.length > 7000) return redirect(`${displayUrl}&canva=failed`, [clear]);
  return redirect(displayUrl, [
    clear, cookie(sessionCookies[0], encrypted.slice(0, 3500), duration),
    cookie(sessionCookies[1], encrypted.slice(3500), duration),
  ]);
}

function dimensions(input) {
  const width = Number(input.width);
  const height = Number(input.height);
  if (![width, height].every((value) => Number.isInteger(value) && value >= 40 && value <= 8000) || width * height > 25_000_000) return null;
  return { type: 'custom', width, height };
}

function apiRequest(input) {
  const check = (value) => typeof value === 'string' && idPattern.test(value);
  const designId = check(input.designId) ? input.designId : '';
  const templateId = check(input.templateId) ? input.templateId : '';
  switch (input.action) {
    case 'list':
      return ['/designs'];
    case 'create': {
      const designType = dimensions(input);
      return designType && ['/designs', { design_type: designType, title: 'Study Studio design' }];
    }
    case 'resize': {
      const designType = dimensions(input);
      return designId && designType && ['/resizes', { design_id: designId, design_type: designType }];
    }
    case 'export':
      return designId && ['png', 'pdf', 'pptx'].includes(input.format) &&
        ['/exports', { design_id: designId, format: { type: input.format } }];
    case 'dataset':
      return templateId && [`/brand-templates/${templateId}/dataset`];
    case 'autofill': {
      const keys = Array.isArray(input.fields) ? input.fields : [];
      if (!templateId || !keys.length || keys.length > 30 || !keys.every((key) => typeof key === 'string' && /^[\p{L}\p{N} ._-]{1,100}$/u.test(key))) return null;
      // Only placeholders are transmitted. Student-provided replacements remain in the browser.
      const data = Object.fromEntries(keys.map((key, index) => [key, { type: 'text', text: `[AG FIELD ${index + 1}]` }]));
      return ['/autofills', { brand_template_id: templateId, title: 'Study Studio design', data }];
    }
    case 'job':
      return ['resizes', 'exports', 'autofills'].includes(input.kind) && check(input.jobId) && [`/${input.kind}/${input.jobId}`];
    default:
      return null;
  }
}

export default async (request) => {
  const url = new URL(request.url);
  const action = url.searchParams.get('action') || 'status';
  const config = configuration();
  const cookies = readCookies(request);
  const session = config && open(config.key, 'session', sessionCookies.map((key) => cookies[key] || '').join(''));
  if (action === 'status' && request.method === 'GET') return json({ available: Boolean(config), connected: Boolean(session) });
  if (!config) return json({ error: 'Canva Connect is not configured.' }, 503);
  if (action === 'login' && request.method === 'GET') return authorize(config);
  if (action === 'callback' && request.method === 'GET') {
    try { return await callback(config, cookies, url); } catch { return redirect(`${displayUrl}&canva=failed`, [cookie(oauthCookie, '', 0)]); }
  }
  if (request.method !== 'POST' || request.headers.get('origin') !== appOrigin) return json({ error: 'Request not allowed.' }, 403);
  if (action === 'logout') return json({ ok: true }, 200, sessionCookies.map((key) => cookie(key, '', 0)));
  if (!session) return json({ error: 'Connect a Canva account to continue.' }, 401);
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json') || Number(request.headers.get('content-length') || 0) > 8192) return json({ error: 'Invalid request.' }, 400);
  const input = await request.json().catch(() => null);
  const actionSpec = input && apiRequest(input);
  if (!actionSpec) return json({ error: 'Choose a supported Canva action.' }, 400);
  const [path, body] = actionSpec;
  try {
    const upstream = await fetch(`${canvaApi}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${session.token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10_000),
      redirect: 'error',
    });
    if (!upstream.ok) return json({ error: upstream.status === 403 ? 'This action requires permission and an eligible Canva plan.' : 'Canva rejected or could not complete this request.' }, upstream.status);
    return json(await upstream.json());
  } catch {
    return json({ error: 'The connection to Canva was interrupted.' }, 502);
  }
};
