import { useEffect, useState } from 'react';
import { StudioControl } from './components/StudioControl';
import { EditorStudio, editorToolFromLocation } from './studio/EditorStudio';
import { clearLegacyAdminSession, hasAdminCallback } from './lib/controlAuth';
import { GpaCalculator } from './components/GpaCalculator';
import { LandingPage } from './components/LandingPage';
import { Sidebar } from './components/Sidebar';
import { StudyWorkspace } from './components/StudyWorkspace';
import { isLearnerCallback } from './lib/learnerAuth';
import { useStudyProfile } from './hooks/useStudyProfile';
import { loadSharedContent, mergeSharedSubjects } from './lib/contentLibrary';
import { recordQuizAttempt, reviewFlashcard, saveNote, toggleBookmark, toggleModule } from './lib/studyProfile';

export default function App() {
  const [tool, setTool] = useState(editorToolFromLocation);
  const [view, setView] = useState(() => hasAdminCallback() && !isLearnerCallback() ? 'admin' : editorToolFromLocation() ? 'editor' : 'home');
  const [subjects, setSubjects] = useState([]);
  const [catalogError, setCatalogError] = useState(false);
  const [reloadCatalog, refresh] = useState(0);
  const [selectedSubject, setSelectedSubject] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const cloud = useStudyProfile();
  const { profile, updateProfile, theme, setTheme, store } = cloud;
  const subject = selectedSubject ? subjects.find((candidate) => candidate.id === selectedSubject) : null;

  useEffect(() => {
    clearLegacyAdminSession();
    let active = true;
    loadSharedContent().then(shared => {
      if (active) { setSubjects(mergeSharedSubjects([], shared.subjects)); setCatalogError(false); }
    }).catch(() => { if (active) setCatalogError(true); });
    return () => { active = false; };
  }, [reloadCatalog]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const clearEditorLocation = () => {
    if (!editorToolFromLocation()) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('studio');
    url.searchParams.delete('canva');
    window.history.replaceState(null, '', url);
  };

  const openEditor = (name) => {
    const url = new URL(window.location.href);
    url.searchParams.set('studio', name);
    url.searchParams.delete('canva');
    if (url.href !== window.location.href) window.history.pushState(null, '', url);
    setTool(name);
    setView('editor');
    setSelectedSubject(null);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0 });
  };

  useEffect(() => {
    const sync = () => {
      const currentTool = editorToolFromLocation();
      setTool(currentTool);
      setView(currentTool ? 'editor' : 'home');
      setSelectedSubject(null);
      setMobileMenuOpen(false);
    };
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  const chooseSubject = (subjectId) => {
    clearEditorLocation();
    setView('study');
    setSelectedSubject(subjectId);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goHome = () => {
    clearEditorLocation();
    setView('home');
    setSelectedSubject(null);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openGpa = () => {
    clearEditorLocation();
    setView('gpa');
    setSelectedSubject(null);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openAdministrator = () => {
    clearEditorLocation();
    setView('admin');
    setSelectedSubject(null);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePublished = (publishedSubjects) => {
    setSubjects(mergeSharedSubjects([], publishedSubjects));
    refresh(n => n+1);
  };

  return (
    <div className="app-shell">
      <Sidebar
        cloud={cloud}
        subjects={subjects}
        selectedSubject={selectedSubject}
        profile={profile}
        onSelect={chooseSubject}
        onHome={goHome}
        activeView={view}
        onOpenGpa={openGpa}
        activeEditor={view === 'editor' ? tool : ''}
        onOpenEditor={openEditor}
        onOpenAdministrator={openAdministrator}
        mobileOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        theme={theme}
        onThemeToggle={() => setTheme((current) => current === 'light' ? 'dark' : 'light')}
      />
      <div className="app-content">
        {catalogError ? <div className="study-notice" role="alert">Could not open the published catalog.<button className="secondary-button" onClick={() => refresh(n => n+1)}>Retry</button></div> : null}
        {cloud.openingError ? <div className="study-notice" role="alert">{cloud.openingError}<button className="secondary-button" onClick={cloud.reopen}>Retry connection</button></div> : null}
        {cloud.failure ? <div className="study-notice" role="alert">{cloud.failure}<button className="secondary-button" onClick={cloud.retry}>Retry save</button></div> : null}
        {cloud.migrationError ? <div className="study-notice" role="alert">{cloud.migrationError}</div> : null}
        {!store && !cloud.openingError && !['admin','home'].includes(view) ? <p role="status">Opening workspace…</p> : null}
        {store && view === 'editor' && tool ? <EditorStudio store={store} tool={tool} subjects={subjects} onChoose={openEditor} onOpenMenu={() => setMobileMenuOpen(true)} /> : null}
        {store && view === 'gpa' ? <GpaCalculator plan={cloud.gpa} setPlan={cloud.setPlan} status={cloud.status} onOpenMenu={() => setMobileMenuOpen(true)} /> : null}
        {view === 'admin' ? <StudioControl subjects={subjects} onPublished={handlePublished} onClose={goHome} onOpenMenu={() => setMobileMenuOpen(true)} /> : null}
        {store && view === 'study' && subject ? (
          <StudyWorkspace
            status={cloud.status}
            subject={subject}
            profile={profile}
            onToggleModule={(moduleId) => updateProfile((current) => toggleModule(current, subject.id, moduleId))}
            onToggleBookmark={(moduleId) => updateProfile((current) => toggleBookmark(current, subject.id, moduleId))}
            onReviewFlashcard={(cardId) => updateProfile((current) => reviewFlashcard(current, subject.id, cardId))}
            onQuizAnswer={(correct) => updateProfile((current) => recordQuizAttempt(current, subject.id, correct))}
            onSaveNote={(note) => updateProfile((current) => saveNote(current, subject.id, note))}
            onOpenMenu={() => setMobileMenuOpen(true)}
          />
        ) : view === 'home' ? <LandingPage subjects={subjects} profile={profile} onChooseSubject={chooseSubject} onOpenMenu={() => setMobileMenuOpen(true)} /> : null}
      </div>
    </div>
  );
}