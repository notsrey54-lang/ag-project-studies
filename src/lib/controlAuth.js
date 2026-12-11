import { getSupabaseConfig, supabaseHeaders } from './supabaseClient.js';

const SESSION = 'ag-control-session-v2';
const VERIFIER = 'ag-control-sign-in-v2';
let startingSession;
let refreshing;

export function clearLegacyAdminSession() {
  window.localStorage.removeItem('ag-study-admin-password-hash');
  window.sessionStorage.removeItem('ag-study-admin-session');
}

export function hasAdminCallback() {
  const query = new URLSearchParams(window.location.search);
  return query.has('code') || query.has('error_code');
}

async function request(path, { body, token, method = 'POST' } = {}) {
  const { url } = getSupabaseConfig();
  const headers = supabaseHeaders();
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${url}${path}`, { method, headers, body: JSON.stringify(body), cache: 'no-store' });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error_description || data.msg || data.error || 'The administrator service is unavailable.');
    error.status = response.status;
    throw error;
  }
  return data;
}

const callControl = (action, fields = {}, token) => request('/functions/v1/content-publish', {
  body: { ...fields, action }, token,
});

const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function sendAdminLink(email) {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  await callControl('send_sign_in', { email, challenge: base64url(new Uint8Array(digest)) });
  window.localStorage.setItem(VERIFIER, JSON.stringify({ verifier, issuedAt: Date.now() }));
}

function currentSession() {
  try { return JSON.parse(window.sessionStorage.getItem(SESSION)); } catch { return null; }
}

function saveSession(session) {
  if (!session.access_token || !session.refresh_token || !Number.isFinite(session.expires_in)) {
    throw new Error('Supabase returned an incomplete session.');
  }
  const result = {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    expiresAt: Date.now() + session.expires_in * 1000,
  };
  window.sessionStorage.setItem(SESSION, JSON.stringify(result));
  return result;
}

function clearSession() {
  window.sessionStorage.removeItem(SESSION);
}

async function accessToken() {
  const session = currentSession();
  if (!session?.accessToken || !session.refreshToken) return null;
  if (session.expiresAt > Date.now() + 60_000) return session.accessToken;
  refreshing ??= request('/auth/v1/token?grant_type=refresh_token', {
    body: { refresh_token: session.refreshToken },
  }).then((data) => {
    if (currentSession()?.refreshToken !== session.refreshToken) return null;
    return saveSession(data).accessToken;
  }).catch((error) => {
    if ([400, 401, 403].includes(error.status)) clearSession();
    throw error;
  }).finally(() => { refreshing = null; });
  return refreshing;
}

export async function recoverAdminSignIn(address) {
  let url;
  try { url = new URL(address.trim()); } catch { /* The form reports invalid addresses below. */ }
  if (!url || !['http://localhost:3000', window.location.origin].includes(url.origin)
      || url.username || url.password || url.pathname !== '/' || !url.searchParams.has('code')) {
    throw new Error('Copy the full address after opening your latest sign-in email. The address must include the sign-in code.');
  }
  await exchangeAdminCode(url.searchParams.get('code'));
}

async function exchangeCallback() {
  const url = new URL(window.location.href);
  const code = url.searchParams.get('code');
  const callbackError = url.searchParams.has('error_code');
  for (const parameter of ['code', 'error', 'error_code', 'error_description']) url.searchParams.delete(parameter);
  history.replaceState(history.state, '', url);
  if (callbackError) throw new Error('This sign-in link is no longer valid. Request a new link.');
  await exchangeAdminCode(code);
}

async function exchangeAdminCode(code) {
  let attempt;
  try { attempt = JSON.parse(window.localStorage.getItem(VERIFIER)); } catch { /* invalid sign-in state */ }
  if (!code || !attempt?.verifier || Date.now() - attempt.issuedAt > 60 * 60_000) {
    throw new Error('Open the sign-in link in the browser that requested it, or request a new link.');
  }
  const session = await request('/auth/v1/token?grant_type=pkce', {
    body: { auth_code: code, code_verifier: attempt.verifier },
  });
  saveSession(session);
  window.localStorage.removeItem(VERIFIER);
}

export function loadAdminSession() {
  startingSession ??= Promise.resolve().then(async () => {
    if (hasAdminCallback()) await exchangeCallback();
    const token = await accessToken();
    if (!token) return null;
    return await callControl('session', {}, token);
  }).catch((error) => {
    if ([400, 401, 403].includes(error.status)) clearSession();
    throw error;
  }).finally(() => { startingSession = null; });
  return startingSession;
}

export async function adminRequest(action, fields) {
  const token = await accessToken();
  if (!token) throw Object.assign(new Error('Sign in again to continue.'), { status: 401 });
  try {
    return await callControl(action, fields, token);
  } catch (error) {
    if (error.status === 401) clearSession();
    throw error;
  }
}

export async function signOutAdmin() {
  const session = currentSession();
  clearSession();
  window.localStorage.removeItem(VERIFIER);
  if (session?.accessToken) {
    await request('/auth/v1/logout?scope=local', { token: session.accessToken });
  }
}
