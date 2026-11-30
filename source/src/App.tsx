import { useEffect } from 'react';
import { StoreProvider, useStore } from './state/store';
import { TimerProvider, fmtClock, useTimer } from './state/timer';
import { ToastProvider } from './state/toast';
import { ConfirmProvider } from './state/confirm';
import { href, useLocation, type Route } from './state/router';
import { activeLog } from './state/selectors';
import { Icon, type IconName } from './components/Icon';
import { Notice } from './components/ui';
import { DashboardPage } from './pages/Dashboard';
import { WorkoutPage } from './pages/Workout';
import { CalendarPage } from './pages/Calendar';
import { PhysioPage } from './pages/Physio';
import { ProgressPage } from './pages/Progress';
import { NutritionPage } from './pages/Nutrition';
import { SettingsPage } from './pages/Settings';
import type { AppState } from './types';

const NAV: { route: Route; label: string; short: string; icon: IconName }[] = [
  { route: 'dashboard', label: 'Dashboard', short: 'Home', icon: 'home' },
  { route: 'workout', label: 'Today’s Workout', short: 'Workout', icon: 'dumbbell' },
  { route: 'calendar', label: 'Weekly Calendar', short: 'Calendar', icon: 'calendar' },
  { route: 'physio', label: 'Physio', short: 'Physio', icon: 'physio' },
  { route: 'progress', label: 'Progress', short: 'Progress', icon: 'chart' },
  { route: 'nutrition', label: 'Nutrition', short: 'Nutrition', icon: 'food' },
  { route: 'settings', label: 'Settings', short: 'Settings', icon: 'settings' },
];

const TITLES: Record<Route, string> = {
  dashboard: 'Dashboard',
  workout: 'Today’s Workout',
  calendar: 'Weekly Calendar',
  physio: 'Physio',
  progress: 'Progress',
  nutrition: 'Nutrition',
  settings: 'Settings',
};

function Nav({ route }: { route: Route }) {
  const { state } = useStore();
  const live = !!activeLog(state);
  return (
    <nav className="nav" aria-label="Main">
      <div className="brand">Strength &amp; Recovery</div>
      {NAV.map((n) => (
        <a key={n.route} href={href(n.route)} aria-current={route === n.route ? 'page' : undefined} aria-label={n.label}>
          <span style={{ position: 'relative', display: 'inline-flex' }}>
            <Icon name={n.icon} />
            {n.route === 'workout' && live && <span aria-hidden="true" style={{ position: 'absolute', top: -2, right: -4, width: 8, height: 8, borderRadius: 4, background: 'var(--good)' }} />}
          </span>
          <span className="nav-label-short">{n.short}</span>
          <span className="nav-label-long">{n.label}</span>
        </a>
      ))}
    </nav>
  );
}

function TimerBar() {
  const t = useTimer();
  if (t.endAt === null) return null;
  const pct = t.total ? Math.min(100, ((t.total - t.remaining) / t.total) * 100) : 100;
  return (
    <div className={`timerbar${t.finished ? ' finished' : ''}`} role="timer" aria-live={t.finished ? 'assertive' : 'off'}>
      <span className="bar" style={{ width: `${pct}%` }} aria-hidden="true" />
      <div className="clock" aria-label={t.finished ? 'Rest finished' : `${t.remaining} seconds of rest left`}>
        {t.finished ? <Icon name="check" width={26} height={26} /> : fmtClock(t.remaining)}
      </div>
      <div className="grow small">
        <div style={{ fontWeight: 650 }}>{t.finished ? 'Rest done' : 'Rest'}</div>
        <div className="muted" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {t.label}
        </div>
      </div>
      {!t.finished && (
        <>
          <button className="btn small" onClick={() => t.add(-15)} aria-label="Take 15 seconds off">
            −15
          </button>
          <button className="btn small" onClick={() => t.add(30)} aria-label="Add 30 seconds">
            +30
          </button>
        </>
      )}
      <button className="btn small primary" onClick={t.stop}>
        {t.finished ? 'OK' : 'Skip'}
      </button>
    </div>
  );
}

function Banners() {
  const { loadWarning, dismissLoadWarning, storageAvailable } = useStore();
  if (!loadWarning && storageAvailable) return null;
  return (
    <div style={{ marginBottom: 12 }}>
      {loadWarning && (
        <Notice tone="alert" title="Saved data could not be read.">
          {loadWarning} A copy was kept in browser storage and the app started fresh. Restore a backup from Settings if you have one.{' '}
          <button className="btn small" onClick={dismissLoadWarning}>
            Dismiss
          </button>
        </Notice>
      )}
      {!storageAvailable && <Notice tone="alert">This browser is blocking storage (for example in private browsing). Your entries will be lost when you close the page.</Notice>}
    </div>
  );
}

function Shell() {
  const { route } = useLocation();
  const { state } = useStore();
  useEffect(() => {
    document.title = `${TITLES[route]} · Strength & Recovery`;
  }, [route]);
  return (
    <TimerProvider sound={state.settings.restSound} vibrate={state.settings.restVibrate}>
      <div className="app">
        <a href="#main" className="sr-only">
          Skip to content
        </a>
        <main className="main" id="main">
          <Banners />
          {route === 'dashboard' && <DashboardPage />}
          {route === 'workout' && <WorkoutPage />}
          {route === 'calendar' && <CalendarPage />}
          {route === 'physio' && <PhysioPage />}
          {route === 'progress' && <ProgressPage />}
          {route === 'nutrition' && <NutritionPage />}
          {route === 'settings' && <SettingsPage />}
        </main>
        <TimerBar />
        <Nav route={route} />
      </div>
    </TimerProvider>
  );
}

export default function App({ initialState }: { initialState?: AppState }) {
  return (
    <StoreProvider initial={initialState}>
      <ToastProvider>
        <ConfirmProvider>
          <Shell />
        </ConfirmProvider>
      </ToastProvider>
    </StoreProvider>
  );
}
