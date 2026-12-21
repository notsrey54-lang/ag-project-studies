import { useRef, useState } from 'react';
import { learnerAccount, leaveAccount, redeemStudyLink, requestStudyLink } from '../lib/learnerAuth';
import './study-account.css';

export function StudyAccount({ cloud }) {
  const modal = useRef();
  const [pending,setPending] = useState(false);
  const [sent,setSent] = useState(false);
  const [message,setMessage] = useState('');
  const [imported,setImported] = useState(false);
  const account = cloud.store?.account || learnerAccount();
  async function run(action) {
    setPending(true);
    setMessage('');
    try { await action(); }
    catch (e) { setMessage(e.message || 'Please retry.'); }
    finally { setPending(false); }
  }
  async function copyGuest() {
    if (!window.confirm('Copy your guest progress, GPA, theme and editor files into ' + account.email +
        '? Continue only if this browser’s study data belongs to you. Existing account items will stay unchanged.')) return;
    const { copied,kept,failed } = await cloud.store.importGuest();
    setMessage([copied.length + ' copied.', kept.length + ' existing items kept.',
      failed.length ? 'Could not copy ' + failed.join(', ') + '. The originals are unchanged.' : ''].join(' '));
    setImported(copied.length > 0);
  }
  return <section className="sync-card">
    <div className="sync-card__top">
      <div>
        <strong>{account ? 'Study account' : 'Encrypted guest workspace'}</strong>
        <p role="status">{cloud.status}</p>
        {!account ? <p>Keep this browser’s site data to retain access.</p> : null}
      </div>
    </div>
    <button type="button" className="secondary-button study-account-trigger" disabled={cloud.busy}
      onClick={() => modal.current.showModal()}>{account ? 'Manage account' : 'Sign in to sync devices'}</button>
    <dialog ref={modal} className="study-account" aria-labelledby="study-account-title"
      onCancel={event => { if (pending || imported) event.preventDefault(); }}>
      <h2 id="study-account-title">{account ? 'Study account' : 'Sync across devices'}</h2>
      {account ? <>
        <p>{account.email}</p>
        <p>Copy guest work only from a browser you own. Existing account copies will be kept.</p>
        {cloud.store && !imported ? <button className="primary-button" disabled={pending} onClick={() => run(copyGuest)}>Copy guest work</button> : null}
        <button className="secondary-button" disabled={pending} onClick={() => run(async () => {
          await leaveAccount(); location.reload();
        })}>Sign out of study account</button>
      </> : <>
        <p>Supabase stores guest work encrypted. Clearing browser data removes your access key. Sign in and copy your guest work to use it on other devices.</p>
        <form onSubmit={e => {
          e.preventDefault();
          const address = e.currentTarget.elements.email.value;
          run(async () => { await requestStudyLink(address); setSent(true); });
        }}>
          <label>Study email<input name="email" type="email" autoComplete="email" required /></label>
          <button className="primary-button" disabled={pending}>Email me a sign-in link</button>
        </form>
        {sent ? <>
          <p>Open the latest link in this browser. Your guest data stays separate until you copy it.</p>
          <details><summary>Link opened a localhost page?</summary>
            <form onSubmit={e => {
              e.preventDefault();
              const address = e.currentTarget.elements.link.value;
              run(async () => { await redeemStudyLink(address); location.reload(); });
            }}>
              <label>Sign-in address<input name="link" type="url" autoComplete="off" required /></label>
              <button className="secondary-button" disabled={pending}>Finish signing in</button>
            </form>
          </details></> : null}
      </>}
      {message ? <p role="status">{message}</p> : null}
      <button type="button" className="secondary-button" disabled={pending}
        onClick={() => imported ? location.reload() : modal.current.close()}>{imported ? 'Open synced workspace' : 'Close'}</button>
    </dialog>
  </section>;
}
