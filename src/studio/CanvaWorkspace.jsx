import { useEffect, useRef, useState } from 'react';
import { canvaRequest } from './studioApi';

const templates = [
  ['Social media posts', 'https://www.canva.com/templates/search/social-media/'],
  ['Instagram posts', 'https://www.canva.com/templates/search/instagram-posts/'],
  ['Education posters', 'https://www.canva.com/templates/search/education-posters/'],
];

function canvaLink(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || !(url.hostname === 'canva.com' || url.hostname.endsWith('.canva.com'))) return '';
    return url.href;
  } catch { return ''; }
}

function embedLink(value) {
  const safe = canvaLink(value);
  if (!safe) return '';
  const url = new URL(safe);
  const designPath = url.pathname.match(/^\/design\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)?\/view\/?$/);
  if (!designPath || !['canva.com', 'www.canva.com'].includes(url.hostname)) return '';
  // Canva's copied embed and smart link URL may include sharing parameters.
  url.searchParams.set('embed', '');
  url.hash = '';
  return url.href;
}

export function CanvaWorkspace() {
  const [connection, setConnection] = useState({});
  const [embed, setEmbed] = useState('');
  const [embedInput, setEmbedInput] = useState('');
  const [notice, setNotice] = useState('');
  const [working, setWorking] = useState(false);
  const [designs, setDesigns] = useState([]);
  const [designId, setDesignId] = useState('');
  const [size, setSize] = useState({ width: 1080, height: 1080 });
  const [format, setFormat] = useState('png');
  const [templateId, setTemplateId] = useState('');
  const [fields, setFields] = useState([]);
  const [downloads, setDownloads] = useState([]);
  const operation = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    canvaRequest('status', {}, controller.signal).then(setConnection).catch(() => {});
    const result = new URLSearchParams(window.location.search).get('canva');
    if (result) setNotice('Canva sign-in did not complete. You can connect again.');
    return () => { controller.abort(); operation.current?.abort(); };
  }, []);

  async function run(work) {
    const controller = new AbortController();
    operation.current = controller;
    setWorking(true);
    setNotice('');
    try { await work(controller.signal); }
    catch (error) { if (error.name !== 'AbortError') setNotice(error.message); }
    finally { if (!controller.signal.aborted) setWorking(false); }
  }

  async function addDesign(design) {
    if (!design?.id) throw new Error('Canva did not return a design.');
    setDesigns((current) => [design, ...current.filter((item) => item.id !== design.id)]);
    setDesignId(design.id);
  }

  async function job(kind, action, fieldsToSend, signal) {
    let current = (await canvaRequest(action, fieldsToSend, signal)).job;
    if (!current?.id) throw new Error('Canva did not return a job ID.');
    for (let attempt = 0; current.status === 'in_progress' && attempt < 40; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      if (signal.aborted) throw new DOMException('Request cancelled', 'AbortError');
      current = (await canvaRequest('job', { kind, jobId: current.id }, signal)).job;
    }
    if (current?.status !== 'success') throw new Error('Canva did not complete the job. Check your account and try again.');
    return current;
  }

  const selected = designs.find((design) => design.id === designId);
  const editUrl = canvaLink(selected?.urls?.edit_url);
  return <section className="studio-tools__panel">
    <div className="studio-tools__row">
      <a className="primary-button" href="https://www.canva.com/" target="_blank" rel="noreferrer">Open Canva</a>
      {connection.available && !connection.connected ? <a className="secondary-button" href="/.netlify/functions/canva?action=login">Connect Canva</a> : null}
      {connection.connected ? <button type="button" className="secondary-button" disabled={working} onClick={() => run(async (signal) => {
        await canvaRequest('logout', {}, signal);
        setConnection({ available: true, connected: false });
        setDesigns([]); setDesignId(''); setFields([]); setDownloads([]);
      })}>Disconnect Canva</button> : null}
    </div>
    <h2>Canva templates</h2>
    <div className="studio-tools__row">{templates.map(([label, url]) => <a className="secondary-button" key={url} href={url} target="_blank" rel="noreferrer">{label}</a>)}</div>
    <form className="studio-tools__row" onSubmit={(event) => {
      event.preventDefault();
      const valid = embedLink(embedInput);
      if (!valid) { setNotice('Paste the Canva view link from Share → Embed.'); return; }
      setNotice('');
      setEmbed(valid);
    }}>
      <label>Canva embed link<input type="url" value={embedInput} onChange={(event) => setEmbedInput(event.target.value)} required placeholder="https://www.canva.com/design/…/view" /></label>
      <button className="secondary-button">Show preview</button>
    </form>
    {embed ? <iframe className="studio-tools__frame" src={embed} title="Canva design preview" allowFullScreen referrerPolicy="no-referrer" /> : null}
    {connection.available === false ? <p role="status">Canva Connect is currently unavailable. Open Canva for editing, or preview a design using a Canva embed link.</p> : null}
    {connection.connected ? <>
      <h2>Design actions</h2>
      <div className="studio-tools__row">
        <button type="button" className="secondary-button" disabled={working} onClick={() => run(async (signal) => {
          const result = await canvaRequest('list', {}, signal);
          setDesigns(result.items || []);
          setDesignId(result.items?.[0]?.id || '');
        })}>Load my Canva designs</button>
        {designs.length ? <label>Design<select value={designId} onChange={(event) => setDesignId(event.target.value)}>
          {designs.map(({ id, title }) => <option key={id} value={id}>{title || 'Untitled design'}</option>)}
        </select></label> : null}
        {editUrl ? <a className="secondary-button" href={editUrl} target="_blank" rel="noreferrer">Edit in Canva</a> : null}
      </div>
      <form className="studio-tools__row" onSubmit={(event) => {
        event.preventDefault();
        const resize = event.nativeEvent.submitter?.value === 'resize';
        run(async (signal) => {
          if (resize) {
            const result = await job('resizes', 'resize', { designId, ...size }, signal);
            await addDesign(result.result?.design);
          } else {
            const result = await canvaRequest('create', size, signal);
            await addDesign(result.design);
          }
        });
      }}>
        {['width', 'height'].map((key) => <label key={key}>{key === 'width' ? 'Width in pixels' : 'Height in pixels'}
          <input type="number" min="40" max="8000" required value={size[key]} onChange={(event) => setSize({ ...size, [key]: event.target.value })} />
        </label>)}
        <button className="primary-button" value="create" disabled={working}>Create design</button>
        <button className="secondary-button" value="resize" disabled={working || !designId}>Resize a copy</button>
      </form>
      <div className="studio-tools__row">
        <label>Export format<select value={format} onChange={(event) => setFormat(event.target.value)}>
          <option value="png">PNG</option><option value="pdf">PDF</option><option value="pptx">PPTX</option>
        </select></label>
        <button type="button" className="secondary-button" disabled={working || !designId} onClick={() => run(async (signal) => {
          setDownloads([]);
          const result = await job('exports', 'export', { designId, format }, signal);
          setDownloads((result.urls || []).map(canvaLink).filter(Boolean));
        })}>Export design</button>
        {downloads.map((url, index) => <a key={url} href={url} target="_blank" rel="noreferrer">Download export {index + 1}</a>)}
      </div>
      <form className="studio-tools__row" onSubmit={(event) => {
        event.preventDefault();
        const fill = event.nativeEvent.submitter?.value === 'autofill';
        run(async (signal) => {
          if (fill) {
            const result = await job('autofills', 'autofill', { templateId, fields }, signal);
            await addDesign(result.result?.design);
          } else {
            const result = await canvaRequest('dataset', { templateId }, signal);
            const textFields = Object.entries(result.dataset || {}).filter(([, item]) => item.type === 'text').map(([field]) => field);
            setFields(textFields.slice(0, 30));
            if (!textFields.length) setNotice('This template has no text fields to fill.');
          }
        });
      }}>
        <label>Canva brand template ID<input value={templateId} required onChange={(event) => { setTemplateId(event.target.value); setFields([]); }} /></label>
        <button className="secondary-button" disabled={working} value="dataset">Load template fields</button>
        <button className="secondary-button" disabled={working || !fields.length} value="autofill">Autofill with placeholders</button>
      </form>
      {fields.length ? <ul>{fields.map((field, index) => <li key={field}>{field} receives [AG FIELD {index + 1}]</li>)}</ul> : null}
      {working ? <p role="status">Waiting for Canva…</p> : null}
    </> : null}
    {notice ? <p className="studio-tools__error" role="alert">{notice}</p> : null}
  </section>;
}
