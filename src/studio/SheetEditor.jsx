import { useEffect, useRef, useState } from 'react';
import { UniverSheetsCorePreset } from '@univerjs/preset-sheets-core';
import sheetsEnUS from '@univerjs/preset-sheets-core/locales/en-US';
import { createUniver, LocaleType, mergeLocales } from '@univerjs/presets';
import '@univerjs/preset-sheets-core/lib/index.css';
import { EditorRibbon } from './EmbeddedWorkspace';

export default function SheetEditor({ initial, onSave }) {
  const host = useRef(null);
  const [workbook, setWorkbook] = useState(null);

  useEffect(() => {
    const element = document.createElement('div');
    element.style.height = '100%';
    host.current.append(element);
    const { univer, univerAPI } = createUniver({
      locale: LocaleType.EN_US,
      locales: { [LocaleType.EN_US]: mergeLocales(sheetsEnUS) },
      presets: [UniverSheetsCorePreset({ container: element })],
    });
    setWorkbook(univerAPI.createWorkbook(initial || { name: 'Study workbook' }));
    return () => queueMicrotask(() => {
      univer.dispose();
      element.remove();
    });
  }, [initial]);

  return <section aria-label="Spreadsheet editor">
    <EditorRibbon ready={!!workbook} onSave={() => onSave(workbook.save())} />
    <div ref={host} className="embedded-sheet-surface" />
  </section>;
}
