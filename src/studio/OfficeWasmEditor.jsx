import { useEffect, useRef, useState } from 'react';
import { officeTemplate } from './officeTemplates.mjs';
import { checkPackage, maxOfficeBytes } from './officePackage.mjs';

const labels = { docx: 'Word', pptx: 'PowerPoint', xlsx: 'Excel' };
export default function OfficeWasmEditor({ extension, name, initial, onSave, onBusy }) {
  const frame = useRef(null);
  const requests = useRef(new Map());
  const dirty = useRef(false);
  const latest = useRef({ onSave, onBusy });
  latest.current = { onSave, onBusy };
  const original = useRef(initial || officeTemplate(extension, 'blank'));
  const [src, setSrc] = useState('');
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('Opening ' + labels[extension] + '…');

  function command(type, payload, responseType) {
    const target = frame.current?.contentWindow;
    if (!target) return Promise.reject(new Error('Editor is not open.'));
    const id = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        requests.current.delete(id);
        reject(new Error('Editor did not respond. Keep your workspace open and retry.'));
      }, 90000);
      requests.current.set(id, { resolve, reject, timeout, responseType });
      target.postMessage({ id, type, payload }, location.origin);
    });
  }
  useEffect(() => {
    let active = true, opening = false;
    const receive = event => {
      if (!active || event.origin !== location.origin || event.source !== frame.current?.contentWindow) return;
      const response = event.data;
      if (!response || typeof response !== 'object') return;
      if (response.type === 'document:ready' && !opening) {
        opening = true;
        const bytes = checkPackage(new Uint8Array(original.current), extension);
        command('document:open-buffer', { fileName: name, buffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), readonly: false }, 'document:opened')
          .then(() => { if (active) { setReady(true); setStatus('Ready'); } })
          .catch(error => { if (active) setStatus(error.message); });
        return;
      }
      if (response.type === 'document:dirty-changed' && response.payload?.dirty === true) {
        dirty.current = true; setStatus('Unsaved changes');
      }
      const pending = requests.current.get(response.id);
      if (!pending || (response.type !== pending.responseType && response.type !== 'document:error')) return;
      clearTimeout(pending.timeout); requests.current.delete(response.id);
      if (response.type === 'document:error') pending.reject(new Error(response.payload?.message || 'Editor operation failed.'));
      else pending.resolve(response.payload || {});
    };
    const warn = event => { if (dirty.current || requests.current.size) { event.preventDefault(); event.returnValue = true; } };
    window.addEventListener('message', receive); window.addEventListener('beforeunload', warn);
    const url = new URL('/editor.html', location.origin);
    url.searchParams.set('embed', '1'); url.searchParams.set('embedOrigin', location.origin);
    setSrc(url.href);
    return () => {
      active = false;
      window.removeEventListener('message', receive); window.removeEventListener('beforeunload', warn);
      for (const pending of requests.current.values()) { clearTimeout(pending.timeout); pending.reject(new Error('Editor closed.')); }
      requests.current.clear();
    };
  }, [extension, name]);
  async function save() {
    if (!ready || saving) return;
    setSaving(true); latest.current.onBusy(true); setStatus('Saving…');
    try {
      const payload = await command('document:save', { targetExt: extension.toUpperCase(), returnOriginalOnTimeout: false }, 'document:saved');
      const file = payload.file;
      if (!(file instanceof Blob) || file.size === 0 || file.size > maxOfficeBytes) throw new Error('Invalid Office export.');
      const bytes = checkPackage(new Uint8Array(await file.arrayBuffer()), extension);
      await latest.current.onSave(bytes);
      dirty.current = payload.dirty === true;
      setStatus(dirty.current ? 'New edits still need saving.' : 'Saved to Supabase.');
    } catch (error) { dirty.current = true; setStatus('Not saved. ' + error.message); }
    finally { setSaving(false); latest.current.onBusy(false); }
  }
  return <section aria-label={labels[extension] + ' editor'}>
    <div className="embedded-ribbon" role="toolbar" aria-label="Studio editing tools">
      <div className="embedded-ribbon__group">
        <button type="button" className="embedded-ribbon__save" disabled={!ready || saving} onClick={save}>{saving ? 'Saving…' : 'Save workspace'}</button>
        <span role="status">{status}</span>
      </div>
    </div>
    <div className="studio-office-surface">
      {src && <iframe ref={frame} title={labels[extension] + ' editor'} src={src} sandbox="allow-scripts allow-same-origin allow-forms" allow="cross-origin-isolated" style={{ width: '100%', height: '100%', border: 0 }} />}
    </div>
  </section>;
}
