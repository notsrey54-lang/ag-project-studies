// Capture only known study content, never auth secrets or arbitrary browser storage.
export const studentLocalKeys = Object.freeze({
  profile: 'ag-project-study-profile',
  gpa: 'ag-study-gpa-plan-v1',
  theme: 'ag-project-theme',
});
export const editorTools = Object.freeze(['word', 'powerpoint', 'excel', 'canva']);
const encoder = new TextEncoder();
const keyPattern = /^(profile|gpa|theme|admin-draft|editor-(word|powerpoint|excel|canva))$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function b64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

// Tagged values avoid ambiguity with user-authored JSON properties. Reject
// unsupported types instead of silently producing incomplete backups.
async function encode(value, ancestors = new Set()) {
  if (value === undefined) return ['undefined'];
  if (value === null) return ['null'];
  const type = typeof value;
  if (type === 'string' || type === 'boolean') return [type, value];
  if (type === 'number') return ['number', Object.is(value, -0) ? '-0' : String(value)];
  if (type === 'bigint') return ['bigint', String(value)];
  if (type !== 'object') throw new Error('Unsupported legacy value');
  if (ancestors.has(value)) throw new Error('Cyclic legacy value needs a dedicated export');
  if (value instanceof Blob) {
    const file = typeof File !== 'undefined' && value instanceof File;
    return [file ? 'file' : 'blob', value.type, b64(new Uint8Array(await value.arrayBuffer())),
      ...(file ? [value.name, value.lastModified] : [])];
  }
  if (value instanceof ArrayBuffer) return ['array-buffer', b64(new Uint8Array(value))];
  if (ArrayBuffer.isView(value)) return ['view', value.constructor.name,
    b64(new Uint8Array(value.buffer, value.byteOffset, value.byteLength))];
  if (value instanceof Date) return ['date', String(value.getTime())];
  const next = new Set(ancestors).add(value);
  if (Array.isArray(value)) {
    const items = [];
    for (let i = 0; i < value.length; i++) {
      items.push(Object.hasOwn(value, i) ? await encode(value[i], next) : ['hole']);
    }
    if (Object.keys(value).some(key => !/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= value.length)) {
      throw new Error('Array has unsupported extra properties');
    }
    return ['array', items];
  }
  if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) {
    throw new Error('Legacy value needs a dedicated export: ' + value.constructor?.name);
  }
  if (Object.getOwnPropertySymbols(value).length) throw new Error('Unsupported symbol properties');
  const items = [];
  for (const [key, item] of Object.entries(value)) items.push([key, await encode(item, next)]);
  return ['object', items];
}

export async function captureLegacyRecords({ storage, readWorkspace, includeAdminDraft = false }) {
  const readers = Object.entries(studentLocalKeys).map(([key, storageKey]) => [key, () => storage.getItem(storageKey)]);
  if (includeAdminDraft) readers.push(['admin-draft', () => storage.getItem('ag-study-content-draft-v1')]);
  for (const tool of editorTools) readers.push(['editor-' + tool, () => readWorkspace(tool)]);
  return Promise.all(readers.map(async ([source, read]) => {
    try {
      const value = await read();
      if (value === null || value === undefined) return { source, status: 'absent' };
      const bytes = encoder.encode(JSON.stringify({ format: 'ag-legacy-v1', source, value: await encode(value) }));
      return { source, status: 'captured', bytes };
    } catch (error) {
      return { source, status: 'blocked', error: error.message };
    }
  }));
}

export async function sha256(bytes) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map(byte => byte.toString(16).padStart(2, '0')).join('');
}

// Storage callbacks must operate using the verified user's authenticated session.
// The destination is content-addressed and immutable. Never delete the local
// source, even after verification. A failed upload/readback cannot become a receipt.
export async function archiveLegacyRecord({ record, userId, upload, download, receipt }) {
  if (!uuidPattern.test(userId) || !keyPattern.test(record.source) ||
      record.status !== 'captured' || !(record.bytes instanceof Uint8Array)) {
    throw new Error('Invalid archive request');
  }
  const digest = await sha256(record.bytes);
  const path = userId + '/' + record.source + '/' + digest + '.json';
  // The callback may return an existing immutable object for an idempotent retry.
  await upload(path, record.bytes);
  const remote = await download(path);
  if (!(remote instanceof Uint8Array) || remote.byteLength !== record.bytes.byteLength ||
      await sha256(remote) !== digest) throw new Error('Archive verification failed');
  const result = { user_id: userId, source_kind: record.source, object_path: path,
    checksum: digest, byte_count: remote.byteLength };
  await receipt(result);
  return result;
}

export const unbase64 = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));

const views = { Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array,
  Uint32Array, Float32Array, Float64Array, BigInt64Array, BigUint64Array, DataView };
function decode(node) {
  const [type, data, bytes, name, modified] = node;
  switch (type) {
    case 'undefined': return undefined;
    case 'null': return null;
    case 'boolean': case 'string': return data;
    case 'number': return Number(data);
    case 'bigint': return BigInt(data);
    case 'date': return new Date(Number(data));
    case 'blob': return new Blob([unbase64(bytes)], { type: data });
    case 'file': return new File([unbase64(bytes)], name, { type: data, lastModified: modified });
    case 'array-buffer': return unbase64(data).buffer;
    case 'view':
      if (!Object.hasOwn(views, data)) throw new Error('Unsupported binary view.');
      return new views[data](unbase64(bytes).buffer);
    case 'object': return Object.fromEntries(data.map(([key, child]) => [key, decode(child)]));
    case 'array': {
      const arr = new Array(data.length);
      data.forEach((value, i) => { if (value[0] !== 'hole') arr[i] = decode(value); });
      return arr;
    }
    default: throw new Error('Unsupported workspace data.');
  }
}

export async function encodeWorkspace(tool, value) {
  if (!editorTools.includes(tool) || value == null) throw new Error('Invalid editor snapshot.');
  return JSON.stringify({ format: 'ag-legacy-v1', source: 'editor-' + tool, value: await encode(value) });
}

export function decodeWorkspace(tool, raw) {
  const envelope = JSON.parse(raw);
  if (envelope.format !== 'ag-legacy-v1' || envelope.source !== 'editor-' + tool || !editorTools.includes(tool)) {
    throw new Error('Incorrect workspace format.');
  }
  return decode(envelope.value);
}
