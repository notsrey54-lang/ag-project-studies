import { useEffect, useId, useState } from 'react';
import { officeRequest, saveOfficeFile } from './studioApi';
import { officeTemplate, officeTemplates } from './officeTemplates.mjs';

let apiRequest;
let apiOrigin;
function loadDocsApi(origin) {
  if (apiOrigin && apiOrigin !== origin) return Promise.reject(new Error('Reload the editor to use the new Docs server.'));
  if (apiRequest) return apiRequest;
  apiOrigin = origin;
  apiRequest = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.async = true;
    script.src = new URL('/web-apps/apps/api/documents/api.js', origin).href;
    script.onload = () => {
      if (window.DocsAPI?.DocEditor) resolve(window.DocsAPI);
      else reject(new Error('ONLYOFFICE Docs did not expose its editor API.'));
    };
    script.onerror = () => { script.remove(); reject(new Error('The ONLYOFFICE Docs server could not be reached.')); };
    document.head.append(script);
  }).catch((error) => { apiRequest = null; apiOrigin = null; throw error; });
  return apiRequest;
}

function OfficeFrame({ session }) {
  const mountId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const id = `studio-office-${mountId}`;
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let disposed = false;
    let editor;
    loadDocsApi(session.docsOrigin).then((api) => {
      if (disposed) return;
      editor = new api.DocEditor(id, {
        ...session.editor,
        events: { onError: (event) => setNotice(event.data?.errorDescription || 'ONLYOFFICE could not open this file.') },
      });
    }).catch((error) => { if (!disposed) setNotice(error.message); });
    return () => { disposed = true; editor?.destroyEditor(); };
  }, [id, session]);
  return <>
    {notice ? <p className="studio-tools__error" role="alert">{notice}</p> : null}
    <div className="studio-tools__frame"><div id={id} /></div>
  </>;
}

export function OfficeWorkspace({ format }) {
  const [availability, setAvailability] = useState(null);
  const [session, setSession] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const presets = officeTemplates[format];

  useEffect(() => {
    const controller = new AbortController();
    officeRequest('status', { signal: controller.signal }).then((status) => setAvailability(status.available))
      .catch((error) => {
        if (error.name !== 'AbortError') { setNotice('Could not check the ONLYOFFICE connection.'); setAvailability(false); }
      });
    return () => controller.abort();
  }, []);

  async function open(bytes, title) {
    setBusy(true);
    setNotice('');
    try { setSession(await officeRequest('open', { bytes, title, format })); }
    catch (error) { setNotice(error.message); }
    finally { setBusy(false); }
  }

  async function removeTemporaryFile() {
    setBusy(true);
    setNotice('');
    try {
      await officeRequest('delete', { ticket: session.browserToken });
      setSession(null);
    } catch (error) { setNotice(error.message); }
    finally { setBusy(false); }
  }

  return <section className="studio-tools__panel">
    {availability === null ? <p role="status">Checking ONLYOFFICE Docs…</p> : null}
    {availability === false ? <p role="status">The ONLYOFFICE server is offline or has yet to be connected. Office templates are available to download.</p> : null}
    {notice ? <p className="studio-tools__error" role="alert">{notice}</p> : null}
    {session ? <>
      <div className="studio-tools__row">
        <button type="button" className="secondary-button" disabled={busy} onClick={() => {
          if (window.confirm('Download your work from ONLYOFFICE before closing. Remove the temporary copy from Study Studio?')) removeTemporaryFile();
        }}>Close and remove temporary copy</button>
      </div>
      <OfficeFrame session={session} />
    </> : <>
      <h2>Templates</h2>
      <div className="studio-tools__templates">
        {presets.map(({ id, label }) => {
          const name = `${label}.${format}`;
          return <article key={id}>
            <h3>{label}</h3>
            <button type="button" className="secondary-button" onClick={() => saveOfficeFile(officeTemplate(format, id), name)}>Download</button>
            {availability ? <button type="button" className="primary-button" disabled={busy} onClick={() => open(officeTemplate(format, id), name)}>Open in ONLYOFFICE</button> : null}
          </article>;
        })}
      </div>
      {availability ? <label className="studio-tools__file">Open a .{format} file
        <input type="file" accept={`.${format}`} disabled={busy} onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          if (!file.name.toLowerCase().endsWith(`.${format}`) || file.size > 10 * 1024 * 1024) {
            setNotice(`Choose a .${format} file under 10 MB.`);
            return;
          }
          open(file, file.name);
        }} />
      </label> : null}
      {busy ? <p role="status">Opening the file…</p> : null}
    </>}
  </section>;
}
