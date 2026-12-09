import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { DEFAULT_PROFILE, getProfile } from './db';
import { checkStreak, type SessionFilter } from './engine';
import { startAutoSync } from './leaderboard';
import { SUBJECTS } from './content';
import Home from './screens/Home';
import Session from './screens/Session';
import Stats from './screens/Stats';
import Leaderboard from './screens/Leaderboard';
import Settings from './screens/Settings';
import { Toasts, useToasts } from './components/Toasts';

type Tab = 'home' | 'stats' | 'board' | 'settings';

const TABS: { id: Tab; ico: string; label: string }[] = [
  { id: 'home', ico: '🏠', label: 'Réviser' },
  { id: 'stats', ico: '📊', label: 'Stats' },
  { id: 'board', ico: '🏆', label: 'Classement' },
  { id: 'settings', ico: '⚙️', label: 'Réglages' }
];

export default function App() {
  const profile = useLiveQuery(getProfile) ?? DEFAULT_PROFILE;
  const [tab, setTab] = useState<Tab>('home');
  const [session, setSession] = useState<SessionFilter | null>(null);
  const toasts = useToasts();

  useEffect(() => {
    document.documentElement.dataset.theme = profile.theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', profile.theme === 'light' ? '#f5f6fa' : '#0f1115');
  }, [profile.theme]);

  useEffect(() => {
    checkStreak().then((r) => {
      if (r.usedFreezes) toasts.push(`🧊 ${r.usedFreezes} protection${r.usedFreezes > 1 ? 's' : ''} utilisée${r.usedFreezes > 1 ? 's' : ''} : ta série est sauvée`);
      if (r.lost) toasts.push('Ta série est retombée à 0. On repart !');
    });
    startAutoSync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (SUBJECTS.length === 0) {
    return (
      <div className="app">
        <h1>Aucune matière</h1>
        <p className="muted">Ajoute des fichiers JSON dans <code>content/&lt;matiere&gt;/</code> puis relance l'app.</p>
      </div>
    );
  }

  if (session) {
    return (
      <div className="app in-session">
        <Toasts items={toasts.items} />
        <Session filter={session} onExit={() => setSession(null)} toast={toasts.push} />
      </div>
    );
  }

  return (
    <div className="app">
      <Toasts items={toasts.items} />
      {tab === 'home' && <Home profile={profile} onStart={setSession} />}
      {tab === 'stats' && <Stats profile={profile} />}
      {tab === 'board' && <Leaderboard profile={profile} toast={toasts.push} />}
      {tab === 'settings' && <Settings profile={profile} toast={toasts.push} />}
      <nav className="tabbar">
        <div>
          {TABS.map((t) => (
            <button key={t.id} className={`tab ${tab === t.id ? 'on' : ''}`} onClick={() => setTab(t.id)}>
              <span className="ico">{t.ico}</span>
              {t.label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
