import { useCallback, useMemo, useState } from 'react';
import { PptxEditor } from '@betteroffice/pptx-react';
import { officeTemplate } from './officeTemplates.mjs';
import { EditorRibbon } from './EmbeddedWorkspace';

const fonts = [];
const hiddenCommands = ['exportPng', 'save'];

export default function PresentationEditor({ initial, onSave }) {
  const [api, setApi] = useState(null);
  const [error, setError] = useState('');
  const file = useMemo(() => initial || officeTemplate('pptx', 'blank'), [initial]);
  const ready = useCallback((editor) => { setApi(editor); }, []);

  return <section aria-label="Presentation editor">
    <EditorRibbon ready={!!api} onSave={async () => onSave(await api.save())} />
    {error ? <p role="alert">{error}</p> : null}
    <div className="embedded-slide-surface">
      <PptxEditor file={file} fonts={fonts} style={{ height: '100%' }}
        onReady={ready} onError={(error) => setError(error.message)}
        hiddenToolbarCommands={hiddenCommands} downloadOnSave={false} />
    </div>
  </section>;
}
