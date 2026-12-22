import { useState } from 'react';
import { Excalidraw, MainMenu } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import { EditorRibbon } from './EmbeddedWorkspace';

const uiOptions = { canvasActions: {
  export: false, saveAsImage: false, loadScene: true, saveToActiveFile: false,
} };

window.EXCALIDRAW_ASSET_PATH = '/studio-design-assets/';

export default function DesignEditor({ initial, onSave }) {
  const [api, setApi] = useState(null);
  function saveScene() {
    const { viewBackgroundColor } = api.getAppState();
    return onSave({
      elements: api.getSceneElements(), files: api.getFiles(), appState: { viewBackgroundColor },
    });
  }
  return <section aria-label="Design editor">
    <EditorRibbon ready={!!api} onSave={saveScene} />
    <div className="embedded-design-surface">
      <Excalidraw initialData={initial} excalidrawAPI={setApi} UIOptions={uiOptions} validateEmbeddable={false}>
        <MainMenu>
          <MainMenu.DefaultItems.LoadScene />
          <MainMenu.DefaultItems.ToggleTheme />
          <MainMenu.DefaultItems.ChangeCanvasBackground />
          <MainMenu.DefaultItems.ClearCanvas />
        </MainMenu>
      </Excalidraw>
    </div>
  </section>;
}
