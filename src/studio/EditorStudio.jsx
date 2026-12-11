import { useState } from 'react';
import { readBranding } from '../lib/branding';
import { OfficeWorkspace } from './OfficeWorkspace';
import { CanvaWorkspace } from './CanvaWorkspace';
import './editor-studio.css';

export const studioTools = {
  word: { label: 'Word documents', format: 'docx' },
  powerpoint: { label: 'PowerPoint slides', format: 'pptx' },
  canva: { label: 'Canva designs' },
};

export function editorToolFromLocation() {
  const tool = new URLSearchParams(window.location.search).get('studio');
  return Object.hasOwn(studioTools, tool) ? tool : '';
}

export function EditorStudio({ tool, subjects, onChoose, onOpenMenu }) {
  const [subjectId, setSubjectId] = useState('');
  const [width, setWidth] = useState(100);
  const selected = subjects.find((subject) => subject.id === subjectId);
  const branding = readBranding(selected);
  const toolInfo = studioTools[tool];
  return <main className="studio-tools" style={branding.accent ? { '--studio-accent': branding.accent } : undefined}>
    <header className="studio-tools__header">
      <div className="studio-tools__row">
        <button type="button" className="secondary-button control-menu" onClick={onOpenMenu}>Menu</button>
        {branding.logo ? <img className="studio-tools__logo" src={branding.logo} alt="" /> : null}
        <div>
          {branding.name ? <p>{branding.name}</p> : null}
          <h1>{toolInfo.label}</h1>
        </div>
      </div>
      <nav className="studio-tools__row" aria-label="Study Studio editors">
        {Object.entries(studioTools).map(([id, item]) => <a className="secondary-button" key={id}
          href={`?studio=${id}`} aria-current={tool === id ? 'page' : undefined}
          onClick={(event) => {
            if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onChoose(id);
          }}>{item.label}</a>)}
      </nav>
    </header>
    <div className="studio-tools__row">
      <label>Subject<select value={subjectId} onChange={(event) => setSubjectId(event.target.value)}>
        <option value="">None</option>
        {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.code} · {subject.name}</option>)}
      </select></label>
      <label className="studio-tools__resize">Workspace width {width}%<input type="range" min="55" max="100" step="1" value={width} onChange={(event) => setWidth(Number(event.target.value))} /></label>
    </div>
    <div className="studio-tools__stage" style={{ '--studio-width': `${width}%` }}>
      {branding.background ? <img className="studio-tools__background" src={branding.background} alt="" /> : null}
      {toolInfo.format ? <OfficeWorkspace key={tool} format={toolInfo.format} /> : <CanvaWorkspace />}
    </div>
  </main>;
}
