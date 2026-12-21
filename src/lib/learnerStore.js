import { getSupabaseConfig, supabaseHeaders } from './supabaseClient.js';
import { b64, unbase64, sha256, editorTools, studentLocalKeys, encodeWorkspace, decodeWorkspace } from './legacyMigration.mjs';
import { learnerToken } from './learnerAuth.js';
import { readWorkspace, hasOldEditorStore } from '../studio/localWorkspace.js';

const keyName = 'ag-private-workspace-v1';
const text = new TextEncoder();
const reader = new TextDecoder('utf-8', { fatal: true });
export const editorSlots = editorTools.map(tool => 'editor-' + tool);
export const slots = [...Object.keys(studentLocalKeys), ...editorSlots];

async function browserKeys() {
  // Store credentials only, never the study contents. A second tab must use the same key pair.
  const provision = () => {
    const prior = localStorage.getItem(keyName);
    if (prior !== null) return JSON.parse(prior);
    const fresh = {
      device: Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2, '0')).join(''),
      secret: b64(crypto.getRandomValues(new Uint8Array(32))),
    };
    localStorage.setItem(keyName, JSON.stringify(fresh));
    return JSON.parse(localStorage.getItem(keyName));
  };
  const credentials = navigator.locks ? await navigator.locks.request(keyName, provision) : provision();
  if (!/^[0-9a-f]{64}$/.test(credentials?.device)) throw new Error('Your browser workspace key is unavailable.');
  const key = await crypto.subtle.importKey('raw', unbase64(credentials.secret), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { device:credentials.device, key };
}

async function seal(key, slot, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name:'AES-GCM', iv, additionalData:text.encode(slot) },key,bytes);
  const joined = new Uint8Array(12 + sealed.byteLength);
  joined.set(iv); joined.set(new Uint8Array(sealed),12);
  return text.encode('v1.' + b64(joined));
}
async function openEnvelope(key, slot, bytes) {
  const raw = reader.decode(bytes);
  if (!raw.startsWith('v1.')) throw new Error('Unknown encrypted workspace format.');
  const box = unbase64(raw.slice(3));
  return new Uint8Array(await crypto.subtle.decrypt({
    name:'AES-GCM',iv:box.subarray(0,12),additionalData:text.encode(slot),
  },key,box.subarray(12)));
}

async function legacySource(slot) {
  if (editorSlots.includes(slot)) {
    const tool = slot.slice(7);
    const snapshot = await readWorkspace(tool);
    return snapshot == null ? null : encodeWorkspace(tool,snapshot);
  }
  const raw = localStorage.getItem(studentLocalKeys[slot]);
  if (raw === null) return null;
  if (slot === 'theme') {
    if (!['light','dark'].includes(raw)) throw new Error('Unknown theme preference.');
    return JSON.stringify(raw);
  }
  const data = JSON.parse(raw);
  if (data?.version !== 1 || (slot === 'gpa' && !Array.isArray(data.terms))) {
    throw new Error('An older study record needs recovery. The original is unchanged.');
  }
  return raw;
}

function storeError(status, message) {
  return Object.assign(new Error(message || 'Supabase is unavailable. Retry before leaving.'), { status });
}

export function createLearnerStore(account) {
  let keys;
  const revisions = new Map();
  const loading = new Map();
  const credentials = () => keys ??= browserKeys();
  async function request(slot, suffix = '', bytes) {
    const headers = supabaseHeaders();
    if (account) headers.Authorization = 'Bearer ' + await learnerToken(account.id);
    else headers['x-study-device'] = (await credentials()).device;
    headers['Content-Type'] = 'application/octet-stream';
    const response = await fetch(getSupabaseConfig().url + '/functions/v1/study-data?slot=' + slot + suffix, {
      headers, method:bytes ? 'POST' : 'GET', body:bytes, cache:'no-store', signal:AbortSignal.timeout(60000),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw storeError(response.status, body.error);
    }
    return response;
  }
  async function fetchRaw(slot) {
    const res = await request(slot);
    if (res.status === 204) return { revision:0, raw:null };
    const bytes = new Uint8Array(await res.arrayBuffer());
    const revision = Number(res.headers.get('x-study-revision'));
    if (!Number.isSafeInteger(revision) || revision < 1 || await sha256(bytes) !== res.headers.get('x-study-checksum')) {
      throw new Error('Could not verify the saved study data.');
    }
    return { revision,raw:reader.decode(account ? bytes : await openEnvelope((await credentials()).key,slot,bytes)) };
  }
  async function putRaw(slot, raw, importing = false) {
    const expected = revisions.get(slot);
    if (expected === undefined || !slots.includes(slot)) throw new Error('Open the existing copy before saving.');
    if (importing && expected !== 0) throw storeError(409, 'An existing copy was kept.');
    const plain = text.encode(raw);
    const bytes = account ? plain : await seal((await credentials()).key,slot,plain);
    let saved;
    try {
      const res = await request(slot, '&revision=' + expected + (importing ? '&import=1' : ''),bytes);
      saved = await res.json();
    } catch (error) {
      if (error.status !== 409) throw error;
      // An interrupted response may have committed. Accept only an exact retry.
      const existing = await fetchRaw(slot);
      if (existing.revision !== expected + 1 || existing.raw !== raw) throw error;
      revisions.set(slot,existing.revision);
      return;
    }
    if (saved.revision !== expected+1 || saved.checksum !== await sha256(bytes)) throw new Error('Save verification failed.');
    if (importing || editorSlots.includes(slot)) {
      const check = await fetchRaw(slot);
      if (check.raw !== raw || check.revision !== saved.revision) throw new Error('Could not verify the cloud copy.');
    }
    revisions.set(slot,saved.revision);
  }
  async function loadRaw(slot) {
    if (!slots.includes(slot)) throw new Error('Unknown study item.');
    const current = !account && !keys && !localStorage.getItem(keyName)
      ? {revision:0,raw:null} : await fetchRaw(slot);
    revisions.set(slot,current.revision);
    if (current.raw !== null || account) return current.raw;
    // Only this browser's encrypted guest area can receive old device data automatically.
    const raw = await legacySource(slot);
    if (raw !== null) {
      try { await putRaw(slot,raw,true); }
      catch (error) {
        if (error.status !== 409) throw error;
        const winner = await fetchRaw(slot);
        if (!winner.raw) throw error;
        revisions.set(slot,winner.revision);
        return winner.raw;
      }
    }
    return raw;
  }
  function readRaw(slot) {
    if (!loading.has(slot)) loading.set(slot,loadRaw(slot).finally(() => loading.delete(slot)));
    return loading.get(slot);
  }
  async function read(slot) {
    const raw = await readRaw(slot);
    if (raw === null) return undefined;
    return editorSlots.includes(slot) ? decodeWorkspace(slot.slice(7),raw) : JSON.parse(raw);
  }
  async function write(slot, value) {
    const raw = editorSlots.includes(slot) ? await encodeWorkspace(slot.slice(7),value) : JSON.stringify(value);
    return putRaw(slot,raw);
  }
  async function importGuest() {
    if (!account) throw new Error('Sign in to import browser data.');
    const guest = createLearnerStore(null);
    const occupied = new Set((await (await request('index')).json()).items.map(item => item.kind));
    const result = { copied:[],kept:[],failed:[] };
    for (const slot of slots) {
      try {
        const raw = await guest.readRaw(slot);
        if (raw === null) continue;
        if (occupied.has(slot)) { result.kept.push(slot); continue; }
        // Only an absent slot may be imported. Never advance the revision of a slot
        // displayed in this tab to a newer one from a different device.
        revisions.set(slot,0);
        await putRaw(slot,raw,true);
        result.copied.push(slot);
      } catch { result.failed.push(slot); }
    }
    return result;
  }
  async function migrateEditors() {
    if (account || !await hasOldEditorStore()) return [];
    const { items } = await (await request('index')).json();
    const failed = [];
    for (const slot of editorSlots) {
      if (items.some(entry => entry.kind === slot) || revisions.has(slot)) continue;
      try { await readRaw(slot); } catch { failed.push(slot); }
    }
    return failed;
  }
  return { account,read,write,readRaw,importGuest,migrateEditors };
}
