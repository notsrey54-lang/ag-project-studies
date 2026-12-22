import { useEffect, useRef, useState } from 'react';
import { ContentStudio } from './ContentStudio';
import {
  buildContentDocument, CHAPTER_SECTIONS, createBlankFlashcard, createBlankFormula,
  createBlankGlossaryItem, createBlankMaterial, createBlankModule, createBlankQuizQuestion,
  createBlankResource, createBlankSubject, normalizeSubjects,
  validateContentSubjects,
} from '../lib/contentLibrary';
import { developmentRequest as adminRequest, readDevelopmentPublished, resetDevelopmentPublished } from '../lib/developmentControl';
import { brandingAsset, readBranding } from '../lib/branding';
import './studio-control.css';

const controls = [
  ['modules', 'Chapters', createBlankModule, ['title', 'titleAr', 'subtitle', 'subtitleAr', 'duration', 'section']],
  ['materials', 'Notes', createBlankMaterial, ['title', 'titleAr', 'summary', 'summaryAr', 'body', 'bodyAr', 'example', 'exampleAr', 'chapterId']],
  ['resources', 'Resources', createBlankResource, ['title', 'titleAr', 'type', 'url', 'description', 'chapterId']],
  ['flashcards', 'Flashcards', createBlankFlashcard, ['prompt', 'promptAr', 'answer', 'answerAr', 'label', 'chapterId']],
  ['quiz', 'Quizzes', createBlankQuizQuestion, ['prompt', 'promptAr', 'options', 'answer', 'explanation', 'explanationAr', 'chapterId']],
  ['glossary', 'Glossary', createBlankGlossaryItem, ['term', 'termAr', 'definition', 'definitionAr']],
  ['formulas', 'Formulas', createBlankFormula, ['name', 'nameAr', 'expression', 'explanation', 'example']],
];
const subjectFields = ['code', 'name', 'shortName', 'description', 'descriptionAr', 'eyebrow', 'eyebrowAr', 'color'];
const labels = {
  shortName: 'Short name', chapterId: 'Chapter', titleAr: 'Title in Arabic', nameAr: 'Name in Arabic',
  promptAr: 'Prompt in Arabic', summaryAr: 'Summary in Arabic', bodyAr: 'Body in Arabic',
  subtitleAr: 'Subtitle in Arabic', exampleAr: 'Example in Arabic', explanationAr: 'Explanation in Arabic',
  answerAr: 'Answer in Arabic', termAr: 'Term in Arabic', definitionAr: 'Definition in Arabic',
  descriptionAr: 'Description in Arabic', eyebrow: 'Subject heading', eyebrowAr: 'Subject heading in Arabic',
};
const longFields = /^(body|summary|description|explanation|definition|example)/;
const labelFor = (key) => labels[key] || key[0].toUpperCase() + key.slice(1);

function Field({ name, value, onChange, subject, quiz }) {
  const change = (event) => onChange(event.target.value);
  const label = labelFor(name);
  const direction = name.endsWith('Ar') ? 'rtl' : undefined;
  const options = name === 'section' ? CHAPTER_SECTIONS :
    name === 'chapterId' ? [{ id: '', label: 'All chapters' }, ...subject.modules.map((item) => ({ id: item.id, label: item.title }))] :
    name === 'color' ? ['gold', 'green', 'blue', 'purple'].map((id) => ({ id, label: labelFor(id) })) :
    name === 'answer' && quiz ? [0, 1, 2, 3].map((id) => ({ id, label: `Option ${id + 1}` })) : null;
  if (options) {
    return <label>{label}<select value={value ?? ''} onChange={change}>
      {options.map(({ id, label: itemLabel }) => <option key={id} value={id}>{itemLabel}</option>)}
    </select></label>;
  }
  if (name === 'options') {
    return <div className="control-grid">{Array.from({ length: 4 }, (_, index) => (
      <label key={index}>Option {index + 1}<input value={value?.[index] || ''} onChange={(event) => {
        const next = Array.from({ length: 4 }, (_, position) => value?.[position] || '');
        next[index] = event.target.value;
        onChange(next);
      }} /></label>
    ))}</div>;
  }
  if (longFields.test(name)) return <label>{label}<textarea dir={direction} rows={name.startsWith('body') ? 8 : 3} value={value ?? ''} onChange={change} /></label>;
  return <label>{label}<input dir={direction} value={value ?? ''} onChange={change} /></label>;
}

function Collection({ definition, subject, update }) {
  const [key, heading, create, fields] = definition;
  const items = subject[key];
  function move(index, offset) {
    const ordered = [...items];
    const [item] = ordered.splice(index, 1);
    ordered.splice(index + offset, 0, item);
    update({ [key]: ordered });
  }
  return <section>
    <div className="control-row"><h2>{heading}</h2><button type="button" className="secondary-button" onClick={() => update({ [key]: [...items, create()] })}>Add item</button></div>
    <div className="control-list">
      {items.map((item, index) => <details key={item.id} className="control-item">
        <summary>{item.title || item.prompt || item.name || item.term || `Item ${index + 1}`}</summary>
        <div className="control-grid">
          {fields.map((name) => <Field key={name} name={name} value={item[name]} quiz={key === 'quiz'} subject={subject}
            onChange={(value) => update({ [key]: items.map((entry) => entry.id === item.id
              ? { ...entry, [name]: name === 'answer' && key === 'quiz' ? Number(value) : value } : entry) })} />)}
        </div>
        <div className="control-row">
          <button type="button" disabled={index === 0} onClick={() => move(index, -1)}>Move up</button>
          <button type="button" disabled={index === items.length - 1} onClick={() => move(index, 1)}>Move down</button>
          <button type="button" onClick={() => {
            if (window.confirm('Remove this item from the current draft?')) update({ [key]: items.filter((entry) => entry.id !== item.id) });
          }}>Remove</button>
        </div>
      </details>)}
    </div>
  </section>;
}

function Branding({ subject, update, run, busy }) {
  const branding = readBranding(subject);
  function patch(fields) {
    update({ metadata: { ...subject.metadata, branding: { ...branding, ...fields } } });
  }
  return <section>
    <h2>Subject branding</h2>
    <p>Development branding images remain in this browser. Use small approved images.</p>
    <div className="control-grid">
      <label>Studio name<input value={branding.name} maxLength={64} onChange={(event) => patch({ name: event.target.value })} /></label>
      <label>Accent color<input type="color" value={branding.accent || '#b8860b'} onChange={(event) => patch({ accent: event.target.value })} /></label>
      {Object.entries({ picture: 'Subject picture', logo: 'Logo', background: 'Editor background' }).map(([key, label]) => (
        <div className="control-item" key={key}>
          <label>{label}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(event) => {
            const input = event.target;
            const file = input.files?.[0];
            input.value = '';
            if (!file) return;
            run(async () => {
              const { asset } = await adminRequest('upload_asset', await brandingAsset(file));
              patch({ [key]: asset.url });
              return `${label} ready. Apply the development catalog to preview it.`;
            });
          }} /></label>
          {branding[key] ? <><img src={branding[key]} alt={label} /><button type="button" onClick={() => patch({ [key]: '' })}>Remove image</button></> : null}
        </div>
      ))}
    </div>
  </section>;
}

export function StudioControl({ subjects, onPublished, onClose, onOpenMenu }) {
  const [access, setAccess] = useState({ loading: true });
  const [catalog, setCatalog] = useState([]);
  const [selectedId, select] = useState('');
  const [section, setSection] = useState('subject');
  const [cloudVersion, setCloudVersion] = useState(0);
  const [history, setHistory] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [previous, setPrevious] = useState(null);
  const [recovery, setRecovery] = useState(null);
  const [saveNotice, setSaveNotice] = useState('');
  const recoveryVersion = useRef(0);
  const queue = useRef(Promise.resolve());
  const [status, setStatus] = useState({ busy: false });
  const subject = catalog.find((item) => item.id === selectedId) || catalog[0];
  const definition = controls.find(([key]) => key === section);

  useEffect(() => {
    let active = true;
    Promise.all([adminRequest('load_draft'),adminRequest('load_draft',{draftKey:'autosave-development'})]).then(([draft,recovered])=>{
      if(!active)return;
      recoveryVersion.current=recovered.draft?.version||0;
      setRecovery(recovered.draft?.document?.subjects||null);
      setCatalog(normalizeSubjects(draft.draft?.document?.subjects||readDevelopmentPublished()||subjects));
      setCloudVersion(draft.draft?.version||0);
      setDirty(false);
      setAccess({email:'Development mode',draftKey:'autosave-development'});
    }).catch(error=>{if(active)setAccess({error:error.message});});
    return () => { active=false; };
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function run(action) {
    setStatus({ busy: true });
    try {
      setStatus({ message: await action() });
    } catch (error) {
      setStatus({ error: error.message });
    }
  }

  function changeCatalog(next) {
    setCatalog(next);
    setDirty(true);
  }
  function update(patch) {
    if (subject) changeCatalog(catalog.map((item) => item.id === subject.id ? { ...item, ...patch } : item));
  }
  async function saveDraft() {
    const result = await adminRequest('save_draft', { document: buildContentDocument(catalog), baseVersion: cloudVersion, checkpoint: true });
    setCloudVersion(result.draft.version);
    setDirty(false);
    setSaveNotice('');
    return `Development draft version ${result.draft.version} saved in this browser.`;
  }
  async function publish() {
    const errors = validateContentSubjects(catalog);
    if (errors.length) throw new Error(errors.join(' '));
    const document = buildContentDocument(catalog);
    await adminRequest('publish', { content: document });
    onPublished(document.subjects);
    setDirty(false);
    setSaveNotice('');
    return 'Development catalog applied in this browser. Shared Supabase catalog unchanged.';
  }
  function exportCatalog() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(buildContentDocument(catalog), null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'ag-study-catalog.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function importCatalog(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !window.confirm('Replace the current draft with this catalog file?')) return;
    await run(async () => {
      if (file.size > 8_000_000) throw new Error('The catalog file is too large.');
      const document = JSON.parse(await file.text());
      if (!Array.isArray(document?.subjects) || !document.subjects.length || document.subjects.length > 200) throw new Error('Choose a catalog containing 1 to 200 subjects.');
      changeCatalog(normalizeSubjects(document.subjects));
      return 'Catalog imported into the draft.';
    });
  }
  async function loadCloudDraft() {
    const result = await adminRequest('load_draft');
    if (!result.draft) throw new Error('There is no saved development draft.');
    const restored = normalizeSubjects(result.draft.document.subjects);
    setCatalog(restored);
    setCloudVersion(result.draft.version);
    setDirty(false);
    return `Draft version ${result.draft.version} loaded.`;
  }
  async function restoreVersion(version) {
    if (!window.confirm('Restore this checkpoint as the current draft?')) return;
    await run(async () => {
      const result = await adminRequest('restore_version', { version, baseVersion: cloudVersion });
      const restored = normalizeSubjects(result.draft.document.subjects);
      setCatalog(restored);
      setCloudVersion(result.draft.version);
      setDirty(false);
      setHistory(null);
      return 'Checkpoint restored.';
    });
  }
  useEffect(() => {
    if (!dirty || !access.draftKey) return;
    let current = true;
    setSaveNotice('Saving a recovery copy…');
    const timer = setTimeout(() => {
      queue.current = queue.current.then(async () => {
        if (!current) return;
        const result = await adminRequest('save_draft', {
          draftKey:access.draftKey, document:buildContentDocument(catalog),
          baseVersion:recoveryVersion.current, checkpoint:false,
        });
        recoveryVersion.current = result.draft.version;
        if (current) {
          setRecovery(catalog);
          setSaveNotice('Recovery copy saved in this browser.');
        }
      }).catch(() => { if (current) setSaveNotice('Autosave failed. Keep the panel open and save a draft.'); });
    }, 900);
    return () => { current=false; clearTimeout(timer); };
  }, [catalog,dirty,access.draftKey]);

  return <main className="studio-control">
    <header className="control-row">
      <button type="button" className="secondary-button control-menu" onClick={onOpenMenu}>Menu</button>
      <h1>Control panel</h1>
      <button type="button" className="secondary-button" onClick={onClose}>Back to study studio</button>
    </header>
    {access.loading ? <p role="status">Opening development workspace…</p> : null}
    {access.error ? <p role="alert">{access.error}</p> : null}
    {access.email ? <>
      <p role="status">Public development mode. Edits, drafts and preview changes stay in this browser. The shared Supabase catalog and learner data remain protected.</p>
      <div className="control-row">
        <button type="button" className="primary-button" disabled={status.busy} onClick={() => run(publish)}>Apply development catalog</button>
        <button type="button" className="secondary-button" disabled={status.busy} onClick={() => run(saveDraft)}>Save draft</button>
        <button type="button" className="secondary-button" disabled={status.busy} onClick={() => {
          if (!dirty || window.confirm('Replace the draft with the saved development copy?')) run(loadCloudDraft);
        }}>Load saved draft</button>
        <button type="button" className="secondary-button" disabled={status.busy} onClick={() => run(async () => {
          const result = await adminRequest('list_versions');
          setHistory(result.versions);
        })}>Version history</button>
        <button type="button" className="secondary-button" onClick={exportCatalog}>Export catalog</button>
        <button type="button" className="secondary-button" disabled={status.busy} onClick={() => { if (window.confirm('Stop using the development preview? Your saved drafts are retained.')) { resetDevelopmentPublished(); window.location.reload(); } }}>Return to shared catalog</button>
        <label className="control-import">Import catalog<input type="file" accept="application/json,.json" disabled={status.busy} onChange={importCatalog} /></label>
      </div>
      {previous || recovery ? <div className="control-row">
        {previous ? <button type="button" className="secondary-button" disabled={status.busy} onClick={() => {
          if (!dirty || window.confirm('Load the original browser draft into the editor?')) changeCatalog(normalizeSubjects(previous));
        }}>Open previous browser draft</button> : null}
        {recovery ? <button type="button" className="secondary-button" disabled={status.busy} onClick={() => {
          if (!dirty || window.confirm('Load the recovery copy into the editor?')) changeCatalog(normalizeSubjects(recovery));
        }}>Open autosave</button> : null}
      </div> : null}
      {saveNotice ? <p role="status">{saveNotice}</p> : null}
      {status.busy ? <p role="status">Working…</p> : null}
      {status.message ? <p role="status">{status.message}</p> : null}
      {status.error ? <p role="alert" className="control-error">{status.error}</p> : null}
      {history ? <section className="control-item">
        <div className="control-row"><h2>Version history</h2><button type="button" onClick={() => setHistory(null)}>Close history</button></div>
        {history.length ? <ul>{history.map((version) => (
          <li key={version.id}>{version.label} · {new Date(version.created_at).toLocaleString()} <button type="button" disabled={status.busy} onClick={() => restoreVersion(version.version)}>Restore to draft</button></li>
        ))}</ul> : <p>No saved versions yet.</p>}
      </section> : null}
      <div className="control-layout" aria-busy={Boolean(status.busy)}>
        <aside aria-label="Subjects" className="control-rail">
          <button type="button" className="secondary-button" disabled={status.busy} onClick={() => {
            const next = createBlankSubject();
            changeCatalog([...catalog, next]);
            select(next.id);
            setSection('subject');
          }}>Add subject</button>
          {catalog.map((item) => <button type="button" key={item.id} disabled={status.busy} aria-pressed={subject?.id === item.id} onClick={() => select(item.id)}>{item.code} · {item.name}{item.archived ? ' · Archived' : ''}</button>)}
        </aside>
        {subject ? <div className="control-body">
          <nav className="control-row control-nav" aria-label="Control panel tools">
            {[['subject', 'General'], ['branding', 'Branding'], ...controls, ['blocks', 'Content blocks']].map(([id, label]) => <button type="button" key={id} aria-pressed={section === id} disabled={status.busy} onClick={() => setSection(id)}>{label}</button>)}
          </nav>
          <fieldset className="control-fields" disabled={status.busy}>
            {section === 'subject' ? <section>
              <h2>Subject details</h2>
              <div className="control-grid">{subjectFields.map((name) => <Field key={name} name={name} value={subject[name]} subject={subject} onChange={(value) => update({ [name]: value })} />)}</div>
              <label className="control-checkbox"><input type="checkbox" checked={subject.archived} onChange={(event) => update({ archived: event.target.checked })} />Archive subject on next publish</label>
            </section> : null}
            {section === 'branding' ? <Branding key={subject.id} subject={subject} update={update} run={run} busy={status.busy} /> : null}
            {section === 'blocks' ? <ContentStudio key={subject.id} subject={subject} updateSubject={update} /> : null}
            {definition ? <Collection key={`${subject.id}:${section}`} definition={definition} subject={subject} update={update} /> : null}
          </fieldset>
        </div> : null}
      </div>
    </> : null}
  </main>;
}
