import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AppState } from '../types';
import { loadState, saveState } from '../lib/storage';

interface Store {
  state: AppState;
  /** Apply a change to a copy of the state. The recipe may mutate its argument freely. */
  update: (recipe: (draft: AppState) => void) => void;
  /** Replace the whole state (restore / reset). */
  replace: (next: AppState) => void;
  storageAvailable: boolean;
  saveError: string | null;
  loadWarning: string | null;
  dismissLoadWarning: () => void;
  /** Saved data was upgraded to the current programme on this load. */
  upgraded: boolean;
  dismissUpgraded: () => void;
}

const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ children, initial }: { children: ReactNode; initial?: AppState }) {
  const [boot] = useState(() => (initial ? { state: initial, available: true } : loadState()));
  const [state, setState] = useState<AppState>(boot.state);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [loadWarning, setLoadWarning] = useState<string | null>('recovered' in boot && boot.recovered ? boot.recovered : null);
  const [upgraded, setUpgraded] = useState<boolean>('upgraded' in boot && !!boot.upgraded);
  const latest = useRef(state);
  latest.current = state;
  const dirty = useRef(false);

  const update = useCallback((recipe: (draft: AppState) => void) => {
    setState((prev) => {
      const next = structuredClone(prev);
      recipe(next);
      next.updatedAt = new Date().toISOString();
      return next;
    });
    dirty.current = true;
  }, []);

  const replace = useCallback((next: AppState) => {
    setState(next);
    dirty.current = true;
  }, []);

  const flush = useCallback(() => {
    if (!dirty.current) return;
    const r = saveState(latest.current);
    setSaveError(r.ok ? null : r.error);
    if (r.ok) dirty.current = false;
  }, []);

  // Debounced save after every change.
  useEffect(() => {
    if (!dirty.current) return;
    const t = window.setTimeout(flush, 300);
    return () => window.clearTimeout(t);
  }, [state, flush]);

  // Save immediately when the page is hidden or closed (phones kill background tabs).
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [flush]);

  const value = useMemo<Store>(
    () => ({
      state,
      update,
      replace,
      storageAvailable: boot.available,
      saveError,
      loadWarning,
      dismissLoadWarning: () => setLoadWarning(null),
      upgraded,
      dismissUpgraded: () => setUpgraded(false),
    }),
    [state, update, replace, boot.available, saveError, loadWarning, upgraded],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const s = useContext(StoreContext);
  if (!s) throw new Error('useStore must be used inside StoreProvider');
  return s;
}
