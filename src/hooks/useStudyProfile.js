import { useEffect, useRef, useState } from 'react';
import { createEmptyProfile, normalizeProfile } from '../lib/studyProfile.js';
import { normalizeGpaPlan, createEmptyTerm } from '../lib/gpa.js';
import { learnerAccount, isLearnerCallback, redeemStudyLink } from '../lib/learnerAuth.js';
import { createLearnerStore } from '../lib/learnerStore.js';

let start;
async function open() {
  if (isLearnerCallback()) {
    const url = new URL(location.href);
    history.replaceState(null,'',url.pathname);
    await redeemStudyLink(url.href);
  }
  const store = createLearnerStore(learnerAccount());
  const [profile,gpa,theme] = await Promise.all(['profile','gpa','theme'].map(store.read));
  const plan = normalizeGpaPlan(gpa);
  return { store,profile:normalizeProfile(profile),theme:theme || 'light',
    gpa:plan.terms.length ? plan : { version:1,terms:[createEmptyTerm()] } };
}

export function useStudyProfile() {
  const [data,setData] = useState(() => ({ profile:createEmptyProfile(),theme:'light' }));
  const current = useRef(data);
  const pending = useRef(new Map());
  const timers = useRef(new Map());
  const running = useRef(new Set());
  const [status,setStatus] = useState('Opening study space…');
  const [failure,setFailure] = useState('');
  const [migrationError,setMigrationError] = useState('');
  const [openingError,setOpeningError] = useState('');
  const [attempt,setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    start ??= open();
    start.then(initial => {
      if (!active) return;
      current.current = initial;
      setData(initial);
      setStatus('Connected to Supabase');
      initial.store.migrateEditors().then(errors => {
        if (errors.length) setMigrationError('Original browser files retained. Import pending for ' + errors.join(', '));
      }).catch(() => setMigrationError('Could not check old browser files. Originals are unchanged.'));
    }).catch(error => {
      if (active) setOpeningError(error.message || 'Could not load your saved work.');
    });
    return () => { active = false; };
  }, [attempt]);

  function reopen() {
    start = null;
    setOpeningError('');
    setAttempt(n => n+1);
  }
  async function flush(slot) {
    if (running.current.has(slot) || !pending.current.has(slot)) return;
    running.current.add(slot);
    try {
      while (pending.current.has(slot)) {
        const change = pending.current.get(slot);
        await current.current.store.write(slot,change.value);
        if (pending.current.get(slot) === change) pending.current.delete(slot);
      }
      if (!pending.current.size) {
        setFailure('');
        setStatus('Saved to Supabase');
      }
    } catch (error) {
      setFailure(error.message || 'Cloud save failed. Keep the page open and retry.');
      setStatus('Unsaved changes');
    } finally { running.current.delete(slot); }
  }
  function update(slot,updater) {
    if (!current.current.store) return;
    const value = typeof updater === 'function' ? updater(current.current[slot]) : updater;
    current.current = { ...current.current,[slot]:value };
    setData(current.current);
    setStatus('Saving…');
    pending.current.set(slot,{value});
    clearTimeout(timers.current.get(slot));
    timers.current.set(slot,setTimeout(() => flush(slot),300));
  }
  const retry = () => { for (const key of pending.current.keys()) void flush(key); };
  useEffect(() => {
    const warn = e => {
      if (pending.current.size) { retry(); e.preventDefault(); e.returnValue = ''; }
    };
    const drain = () => { if (document.visibilityState === 'hidden') retry(); };
    window.addEventListener('beforeunload',warn);
    window.addEventListener('online',retry);
    document.addEventListener('visibilitychange',drain);
    return () => {
      window.removeEventListener('beforeunload',warn);
      window.removeEventListener('online',retry);
      document.removeEventListener('visibilitychange',drain);
    };
  },[]);
  return { ...data,status,failure,migrationError,openingError,reopen,retry,
    busy:pending.current.size > 0,
    updateProfile:value => update('profile',value),
    setTheme:value => update('theme',value),
    setPlan:value => update('gpa',value) };
}
