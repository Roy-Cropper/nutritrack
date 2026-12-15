import { lazy, Suspense, useEffect, useState } from 'react';
import { LayoutDashboard, BookOpen, Dumbbell, TrendingUp, Settings as SettingsIcon } from 'lucide-react';
import { registerSW } from 'virtual:pwa-register';
import { UIProvider, useUI } from './ui/UIContext';
import { DateCtx, NavCtx, ProfileCtx, useProfile, type Tab } from './hooks';
import { today } from './lib/dates';
import { Onboarding } from './features/Onboarding';
import { Dashboard } from './features/Dashboard';
import { Diary } from './features/Diary';
// Chart-heavy pages load on first visit (precached by the service worker for offline use).
const Exercise = lazy(() => import('./features/Exercise').then((m) => ({ default: m.Exercise })));
const Progress = lazy(() => import('./features/Progress').then((m) => ({ default: m.Progress })));
import { Settings } from './features/Settings';
import { Spinner } from './ui/components';

const TABS: { id: Tab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'diary', label: 'Diary', icon: BookOpen },
  { id: 'exercise', label: 'Exercise', icon: Dumbbell },
  { id: 'progress', label: 'Progress', icon: TrendingUp },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
];


function ServiceWorker() {
  const ui = useUI();
  useEffect(() => {
    const update = registerSW({
      onNeedRefresh() {
        ui.toast('A new version of NutriTrack is ready.', { action: { label: 'Reload', run: () => update(true) }, duration: 15000 });
      },
      onOfflineReady() { ui.toast('NutriTrack is ready to work offline.'); },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

function Shell() {
  const profile = useProfile();
  const [tab, setTab] = useState<Tab>(() => (sessionStorage.getItem('tab') as Tab) || 'dashboard');
  const [date, setDate] = useState(today());

  useEffect(() => { sessionStorage.setItem('tab', tab); window.scrollTo(0, 0); }, [tab]);
  useEffect(() => {
    const theme = profile?.theme ?? 'dark';
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f8f2f5' : '#160a12');
  }, [profile?.theme]);
  // Keep "today" correct if the app is left open overnight.
  useEffect(() => {
    let last = today();
    const id = setInterval(() => { const t = today(); if (t !== last) { setDate((d) => (d === last ? t : d)); last = t; } }, 60000);
    return () => clearInterval(id);
  }, []);

  if (profile === undefined) return <div style={{ display: 'grid', placeItems: 'center', height: '100%' }}><Spinner /></div>;
  if (!profile || !profile.onboarded) return <UIProvider><ServiceWorker /><Onboarding /></UIProvider>;

  return (
    <ProfileCtx.Provider value={profile}>
      <DateCtx.Provider value={{ date, setDate }}>
        <NavCtx.Provider value={setTab}>
          <UIProvider>
          <ServiceWorker />
          <div className="shell">
            <nav className="bottom-nav" aria-label="Main">
              <div className="side-brand"><img src="./pwa-192.png" alt="" />NutriTrack</div>
              {TABS.map((t) => (
                <button key={t.id} className={`nav-btn ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)} aria-current={tab === t.id ? 'page' : undefined}>
                  <span className="pill"><t.icon size={22} strokeWidth={tab === t.id ? 2.4 : 2} /></span>
                  {t.label}
                </button>
              ))}
            </nav>
            <main className="main">
              <Suspense fallback={<div style={{ display: 'grid', placeItems: 'center', padding: 40 }}><Spinner /></div>}>
              <div className="page" key={tab}>
                {tab === 'dashboard' && <Dashboard />}
                {tab === 'diary' && <Diary />}
                {tab === 'exercise' && <Exercise />}
                {tab === 'progress' && <Progress />}
                {tab === 'settings' && <Settings />}
              </div>
              </Suspense>
            </main>
          </div>
          </UIProvider>
        </NavCtx.Provider>
      </DateCtx.Provider>
    </ProfileCtx.Provider>
  );
}

export default function App() {
  return <Shell />;
}
