import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { officeTemplate } from '../../src/studio/officeTemplates.mjs';

const studio = 'https://ag-study-studioo.netlify.app';
const callback = `${studio}/office/callback`;
const identity = 'https://login.microsoftonline.com/common/oauth2/v2.0';
const scope = 'https://graph.microsoft.com/Files.ReadWrite';
const stateCookie = '__Host-ag_ms_office';
const applications = {
  word: { name: 'Document', extension: 'docx', shortcut: 'https://word.new/', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  powerpoint: { name: 'Presentation', extension: 'pptx', shortcut: 'https://powerpoint.new/', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
  excel: { name: 'Workbook', extension: 'xlsx', shortcut: 'https://excel.new/', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
};

function redirect(location, cookie) {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  if (cookie) headers.set('Set-Cookie', cookie);
  return new Response(null, { status: 303, headers });
}
const cookie = (value, age) => `${stateCookie}=${value}; Max-Age=${age}; Path=/; Secure; HttpOnly; SameSite=Lax`;
const digest = (value) => createHash('sha256').update(value).digest();

function seal(value, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
}

function readState(request, key) {
  const value = (request.headers.get('Cookie') || '').split(';').map((item) => item.trim())
    .find((item) => item.startsWith(`${stateCookie}=`))?.slice(stateCookie.length + 1);
  if (!value || value.length > 2000) return null;
  try {
    const bytes = Buffer.from(value, 'base64url');
    const decoder = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
    decoder.setAuthTag(bytes.subarray(12, 28));
    const attempt = JSON.parse(Buffer.concat([decoder.update(bytes.subarray(28)), decoder.final()]));
    return attempt.expires > Date.now() && Object.hasOwn(applications, attempt.application) ? attempt : null;
  } catch { return null; }
}

function microsoftFileUrl(value) {
  try {
    const url = new URL(value);
    const trusted = ['onedrive.live.com', '1drv.ms', 'sharepoint.com', 'cloud.microsoft', 'office.com', 'officeapps.live.com'];
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port
      && trusted.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))) return url.href;
  } catch { /* Invalid Graph response */ }
  return null;
}

function signIn(application, clientId, key) {
  const verifier = randomBytes(32).toString('base64url');
  const state = randomBytes(32).toString('base64url');
  const auth = new URL(`${identity}/authorize`);
  auth.search = new URLSearchParams({
    client_id: clientId, response_type: 'code', response_mode: 'query', redirect_uri: callback,
    scope, state, code_challenge_method: 'S256', code_challenge: digest(verifier).toString('base64url'),
  });
  return redirect(auth, cookie(seal({ application, verifier, state, expires: Date.now() + 600_000 }, key), 600));
}

async function createFile(attempt, code, clientId, clientSecret) {
  const token = await fetch(`${identity}/token`, {
    method: 'POST',
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: 'authorization_code',
      code, redirect_uri: callback, scope, code_verifier: attempt.verifier }),
    redirect: 'error', signal: AbortSignal.timeout(8500),
  });
  if (!token.ok) throw new Error('Microsoft sign-in did not complete.');
  const { access_token: access } = await token.json();
  if (typeof access !== 'string' || !access) throw new Error('Microsoft did not issue an access token.');

  const app = applications[attempt.application];
  const filename = encodeURIComponent(`${app.name} - ${randomUUID()}.${app.extension}`);
  const result = await fetch(`https://graph.microsoft.com/v1.0/me/drive/root:/${filename}:/content`, {
    method: 'PUT',
    body: officeTemplate(app.extension, 'blank'),
    headers: { Authorization: `Bearer ${access}`, 'Content-Type': app.mime },
    redirect: 'error', signal: AbortSignal.timeout(8500),
  });
  if (!result.ok) throw new Error('OneDrive could not create the file.');
  const target = microsoftFileUrl((await result.json()).webUrl);
  if (!target) throw new Error('Microsoft did not return a valid file URL.');
  return target;
}

export default async (request) => {
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
  const url = new URL(request.url);
  const application = url.searchParams.get('app');
  const isCallback = url.pathname.endsWith('/callback');
  const { MS_OFFICE_CLIENT_ID: clientId, MS_OFFICE_CLIENT_SECRET: clientSecret, MS_OFFICE_STATE_SECRET: stateSecret } = process.env;
  const configured = Boolean(clientId && clientSecret && stateSecret?.length >= 32);
  if (!isCallback) {
    if (!Object.hasOwn(applications, application)) return new Response('Choose Word, PowerPoint, or Excel.', { status: 400 });
    return configured ? signIn(application, clientId, digest(stateSecret)) : redirect(applications[application].shortcut);
  }
  if (!configured) return redirect(studio, cookie('', 0));
  const attempt = readState(request, digest(stateSecret));
  const code = url.searchParams.get('code');
  if (!attempt || attempt.state !== url.searchParams.get('state') || !code || code.length > 4096) {
    return redirect(`${studio}/?studio=${attempt?.application || 'word'}&office=cancelled`, cookie('', 0));
  }
  try {
    return redirect(await createFile(attempt, code, clientId, clientSecret), cookie('', 0));
  } catch {
    return redirect(`${studio}/?studio=${attempt.application}&office=failed`, cookie('', 0));
  }
};

export const config = { path: ['/office/launch', '/office/callback'] };
