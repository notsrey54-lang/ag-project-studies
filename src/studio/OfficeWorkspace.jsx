import { useEffect } from 'react';

export const microsoftOfficeUrl = (app) => `/.netlify/functions/microsoft-office?app=${app}`;

export function OfficeWorkspace({ application, shortcut, label }) {
  const error = new URLSearchParams(window.location.search).get('office');
  const url = microsoftOfficeUrl(application);

  useEffect(() => {
    // Send bookmarks for the retired Studio pages straight to the real editor.
    if (!error) window.location.replace(url);
  }, [error, url]);

  return <section className="studio-tools__panel">
    {error ? <p role="alert">Microsoft sign-in or OneDrive file creation did not complete.</p> : null}
    <a className="primary-button" href={error ? shortcut : url}>Open {label} on the web</a>
  </section>;
}
