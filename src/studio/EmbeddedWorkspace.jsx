import { Component, lazy, Suspense, useEffect, useState } from 'react';
import './embedded-editors.css';

const editors = {
  word: lazy(() => import('./WordEditor')),
  powerpoint: lazy(() => import('./PresentationEditor')),
  excel: lazy(() => import('./SheetEditor')),
  canva: lazy(() => import('./DesignEditor')),
};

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

export function EmbeddedWorkspace({ tool, store }) {
  const [load, setLoad] = useState({ pending: true });
  const Editor = editors[tool];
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
      <Editor initial={load.snapshot} onSave={(snapshot) => store.write('editor-' + tool, snapshot)} />
    </Suspense>
  </EditorBoundary>;
}
