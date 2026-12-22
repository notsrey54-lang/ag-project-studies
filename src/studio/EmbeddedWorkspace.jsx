import { Component, lazy, Suspense, useEffect, useRef, useState } from 'react';
import { checkPackage, maxOfficeBytes } from './officePackage.mjs';
import { officeTemplate, officeTemplates } from './officeTemplates.mjs';
import './embedded-editors.css';

const editors = {
  word: lazy(() => import('./WordEditor')),
  excel: lazy(() => import('./SheetEditor')),
  canva: lazy(() => import('./DesignEditor')),
};
const OfficeEditor = lazy(() => import('./OfficeWasmEditor'));
const FabricDesign = lazy(() => import('./FabricDesignEditor'));
const formats = { word:'docx', powerpoint:'pptx', excel:'xlsx' };

class EditorBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }

  render() {
    return this.state.failed
      ? <p role="alert">The editor could not start. Reload the studio to try again.</p>
      : this.props.children;
  }
}

export function EditorRibbon({ children, onSave, ready = true }) {
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    setStatus('');
    try {
      await onSave();
      setStatus('Saved to Supabase.');
    } catch (error) {
      setStatus('Not saved. ' + error.message + ' Keep the editor open.');
    } finally {
      setSaving(false);
    }
  }
  return <div className="embedded-ribbon" role="toolbar" aria-label="Studio editing tools">
    <div className="embedded-ribbon__group">
      <button type="button" className="embedded-ribbon__save" onClick={save} disabled={!ready || saving}>
        {saving ? 'Saving…' : 'Save workspace'}
      </button>
      <span role="status">{status}</span>
    </div>
    {children}
  </div>;
}

// Keep old rich text and Univer workbooks in their original format even
// when the same learner starts using a native Office file.
function Workspace({ tool, snapshot, store }) {
  const extension = formats[tool];
  const picker = useRef(null);
  const [notice,setNotice] = useState('');
  const [pending,setPending] = useState(false);
  const [state,setState] = useState(() => {
    if (snapshot?.format === 'studio-office-v1') return snapshot;
    if (!extension) return { classic:snapshot };
    const native = tool === 'powerpoint' ? snapshot : undefined;
    const classic = native ? undefined : snapshot;
    return { native,classic,active:classic == null ? 'native' : 'classic' };
  });
  const [version,setVersion] = useState(0);
  const [changed,setChanged] = useState(false);
  const write = value => store.write('editor-' + tool,value);
  if (!extension) return <DesignWorkspace snapshot={snapshot} write={write} />;

  const native = state.active === 'native';
  const Classic = editors[tool];
  const type = extension.toUpperCase();
  const title = state.name || 'Study.' + extension;
  function replace(next) {
    if (pending || !window.confirm('Switch files? Unsaved changes will be lost. The saved workspace stays unchanged until you save again.')) return;
    setState(current => ({ ...current,...next }));
    setVersion(v => v + 1);
    setChanged(true);
    setNotice('');
  }
  async function open(event) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    setPending(true);
    try {
      if (!file.name.toLowerCase().endsWith('.'+extension)) throw new Error('Choose a ' + type + ' file.');
      if (file.size > maxOfficeBytes) throw new Error('Choose a file up to 10 MB.');
      const bytes = checkPackage(new Uint8Array(await file.arrayBuffer()),extension);
      replace({ active:'native',native:bytes,name:file.name });
    } catch (error) {
      setNotice(error.message);
    } finally { setPending(false); }
  }
  async function save(value) {
    const next = { ...state,format:'studio-office-v1',[state.active]:value };
    // Preserve the exact original data shape for classic-only workspaces.
    await write(!native && !next.native ? value : next);
    setState(next);
    setChanged(false);
  }

  return <>
    <div className="embedded-ribbon__group studio-files" role="group" aria-label="Workspace files">
      <strong>{native ? title : 'Previous workspace'}</strong>
      <button type="button" disabled={pending} onClick={() => picker.current.click()}>Open {type}</button>
      <input ref={picker} hidden type="file" aria-label={'Choose ' + type} accept={'.' + extension} onChange={open} />
      {officeTemplates[extension].map(template => <button type="button" key={template.id} disabled={pending}
        onClick={() => replace({active:'native',native:officeTemplate(extension,template.id),name:template.label+'.'+extension})}>
        {template.id === 'blank' ? 'New ' + type : template.label}
      </button>)}
      {state.classic != null && native && <button type="button" onClick={() => replace({active:'classic'})}>Previous workspace</button>}
      {!native && state.native && <button type="button" onClick={() => replace({active:'native'})}>Resume {type}</button>}
      {changed && <span>Save to keep this file</span>}
    </div>
    {notice && <p role="alert">{notice}</p>}
    <EditorBoundary key={version}>
      <Suspense fallback={<p role="status">Opening editor…</p>}>
        {native
          ? <OfficeEditor extension={extension} name={title} initial={state.native} onSave={save} onBusy={setPending} />
          : <Classic initial={state.classic} onSave={save} />}
      </Suspense>
    </EditorBoundary>
  </>;
}

// Old Excalidraw scenes stay intact rather than being silently converted.
function DesignWorkspace({ snapshot, write }) {
  const Legacy = editors.canva;
  const tagged = snapshot?.format === 'studio-design-v2';
  const [state, setState] = useState(() => tagged ? snapshot : {
    format:'studio-design-v2',legacy:snapshot,active:snapshot == null ? 'fabric' : 'legacy'
  });
  const change = active => { if (window.confirm('Switch design? Save first to keep edits.')) setState(old=>({...old,active})); };
  async function save(value) {
    const next={...state,[state.active]:value};
    await write(next);setState(next);
  }
  return <>
    {state.legacy != null && <div className="embedded-ribbon__group">
      <button onClick={()=>change('fabric')} disabled={state.active==='fabric'}>Fabric design</button>
      <button onClick={()=>change('legacy')} disabled={state.active==='legacy'}>Previous canvas</button>
    </div>}
    {state.active==='legacy' ? <Legacy initial={state.legacy} onSave={save}/> : <FabricDesign initial={state.fabric} onSave={save}/>}
  </>;
}

export function EmbeddedWorkspace({ tool, store }) {
  const [load, setLoad] = useState({ pending: true });
  useEffect(() => {
    let active = true;
    store.read('editor-' + tool).then(
      (snapshot) => { if (active) setLoad({ snapshot }); },
      () => { if (active) setLoad({ storageUnavailable: true }); },
    );
    return () => { active = false; };
  }, [tool,store]);
  if (load.pending) return <p role="status">Opening workspace…</p>;
  if (load.storageUnavailable) return <p role="alert">Could not verify your saved file. Reload to retry. The previous copy is unchanged.</p>;
  return <EditorBoundary>
    <Suspense fallback={<p role="status">Loading editor…</p>}>
      <Workspace tool={tool} snapshot={load.snapshot} store={store} />
    </Suspense>
  </EditorBoundary>;
}
