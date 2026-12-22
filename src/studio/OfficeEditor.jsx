import { lazy, useCallback, useEffect, useRef, useState } from 'react';
import { officeTemplate } from './officeTemplates.mjs';
import { checkPackage } from './officePackage.mjs';

const components = {
  docx: lazy(() => import('./NativeDocument')),
  pptx: lazy(() => import('./PresentationEditor')),
  xlsx: lazy(() => import('@betteroffice/xlsx-react').then(module => ({ default:module.XlsxEditor }))),
};
const regions = { docx:'Document',pptx:'Presentation',xlsx:'Spreadsheet' };
const style = { height:'100%',width:'100%' };

export default function OfficeEditor({ extension, name, initial, onSave, onBusy }) {
  const Editor = components[extension];
  // Feeding a new buffer back after each save resets selection and the undo stack.
  const [file] = useState(() => initial || officeTemplate(extension,'blank'));
  const [api,setApi] = useState(null);
  const [message,setMessage] = useState('');
  const [saving,setSaving] = useState(false);
  const pending = useRef(false);
  const edits = useRef(0);
  const unsaved = useRef(false);
  const ready = useCallback(editor => { setApi(editor); },[]);
  const report = useCallback((error,info) => {
    if (!info?.recoverable) setMessage(error?.message || 'Could not open the file.');
  },[]);
  const changed = useCallback(() => {
    edits.current++;
    unsaved.current = true;
    setMessage('Unsaved changes');
  },[]);
  useEffect(() => {
    const warn = event => {
      if (pending.current || unsaved.current) {
        event.preventDefault();
        event.returnValue = true;
      }
    };
    window.addEventListener('beforeunload',warn);
    return () => window.removeEventListener('beforeunload',warn);
  },[]);

  const save = useCallback(async () => {
    if (!api || pending.current) return false;
    pending.current = true;
    onBusy(true);
    setSaving(true);
    setMessage('');
    try {
      if (extension === 'docx') await api.flushPendingInput();
      const version = edits.current;
      const saved = await api.save();
      if (!saved) throw new Error('The editor returned no file.');
      const bytes = saved instanceof Uint8Array ? saved : new Uint8Array(saved);
      await onSave(checkPackage(bytes,extension));
      unsaved.current = version !== edits.current;
      setMessage(unsaved.current ? 'New changes still need saving.' : 'Saved to Supabase.');
    } catch (error) {
      setMessage('Not saved. ' + error.message + ' Keep the editor open.');
    } finally {
      pending.current = false;
      setSaving(false);
      onBusy(false);
    }
    // The host handles toolbar saves and Ctrl/Cmd+S without a file download.
    return false;
  },[api,extension,onSave,onBusy]);

  return <section aria-label={regions[extension] + ' editor'}>
    <div className="embedded-ribbon" role="toolbar" aria-label="Studio editing tools">
      <div className="embedded-ribbon__group">
        <button type="button" className="embedded-ribbon__save" disabled={!api || saving} onClick={save}>
          {saving ? 'Saving…' : 'Save workspace'}
        </button>
        <span role="status">{message}</span>
      </div>
    </div>
    <div className="studio-office-surface">
      <Editor file={file} fileName={name} onReady={ready} onError={report} style={style}
        onDocumentChange={changed} onSaveRequest={save} downloadOnSave={false} />
    </div>
  </section>;
}
