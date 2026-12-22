import { getSupabaseConfig, supabaseHeaders } from './supabaseClient.js';

const sessionKey = 'ag-student-session-v1';
const pendingKey = 'ag-student-link-v1';
const session = () => JSON.parse(sessionStorage.getItem(sessionKey) || 'null');
let refreshing;
const urlSafe = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');

async function auth(path, body, token) {
  const headers = supabaseHeaders();
  if (token) headers.Authorization = 'Bearer ' + token;
  const response = await fetch(getSupabaseConfig().url + '/auth/v1/' + path, {
    headers, method: 'POST', body: JSON.stringify(body), cache: 'no-store',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(response.status === 429
    ? 'Please wait before requesting a new link.'
    : 'Supabase could not complete sign-in. Request a fresh link in this browser.');
  return data;
}

function remember(data) {
  if (!data.access_token || !data.refresh_token || !data.user?.email_confirmed_at || !data.user?.id ||
      data.user.is_anonymous || !Number.isFinite(data.expires_in)) throw new Error('An email-verified account is required.');
  sessionStorage.setItem(sessionKey,JSON.stringify({ token:data.access_token, refresh:data.refresh_token,
    until:Date.now()+1000*data.expires_in, id:data.user.id, email:data.user.email }));
}
export function learnerAccount() {
  const user = session();
  return user && { id:user.id,email:user.email };
}
export async function learnerToken(id) {
  const old = session();
  if (!old || old.id !== id) throw new Error('Your study account changed. Reload the page.');
  if (old.until > Date.now()+60000) return old.token;
  refreshing ??= auth('token?grant_type=refresh_token',{refresh_token:old.refresh})
    .then(data => {
      if (session()?.refresh !== old.refresh || data.user?.id !== id) throw new Error('Session changed.');
      remember(data);
      return data.access_token;
    }).finally(() => { refreshing = null; });
  return refreshing;
}
export async function requestStudyLink(email) {
  const verifier = urlSafe(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier));
  await auth('otp?redirect_to=' + encodeURIComponent(location.origin+'/'),{
    email:email.trim(),create_user:true,code_challenge:urlSafe(new Uint8Array(digest)),code_challenge_method:'s256',
  });
  localStorage.setItem(pendingKey,JSON.stringify({verifier,issuedAt:Date.now()}));
}
export function isLearnerCallback() {
  const query = new URLSearchParams(location.search);
  if (!query.has('code') && !query.has('error_code')) return false;
  try {
    const student = JSON.parse(localStorage.getItem(pendingKey));
    const admin = JSON.parse(localStorage.getItem('ag-control-sign-in-v2'));
    return student?.issuedAt > (admin?.issuedAt || 0);
  } catch { return false; }
}
export async function redeemStudyLink(address) {
  const url = new URL(address);
  if (![location.origin,'http://localhost:3000'].includes(url.origin) || url.username || url.password || url.pathname !== '/') {
    throw new Error('Use the complete address from your sign-in link.');
  }
  const attempt = JSON.parse(localStorage.getItem(pendingKey));
  if (!attempt?.verifier || Date.now()-attempt.issuedAt > 3600000 || !url.searchParams.get('code')) {
    throw new Error('Open your most recent sign-in link in the same browser.');
  }
  const data = await auth('token?grant_type=pkce',{auth_code:url.searchParams.get('code'),code_verifier:attempt.verifier});
  remember(data);
  localStorage.removeItem(pendingKey);
}
export async function leaveAccount() {
  const current = session();
  sessionStorage.removeItem(sessionKey);
  localStorage.removeItem(pendingKey);
  if (current?.token) await auth('logout?scope=local',{},current.token).catch(() => {});
}
