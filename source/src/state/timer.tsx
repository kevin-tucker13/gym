import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

/**
 * Rest timer. Stores an absolute end time, so the countdown stays correct when
 * the phone locks or the tab is throttled in the background.
 */

interface TimerState {
  endAt: number | null;
  total: number;
  label: string;
}

interface TimerApi extends TimerState {
  remaining: number;
  finished: boolean;
  start: (seconds: number, label: string) => void;
  add: (seconds: number) => void;
  stop: () => void;
}

const TimerContext = createContext<TimerApi | null>(null);
const KEY = 'strength-recovery:rest-timer';

let audioCtx: AudioContext | null = null;
function primeAudio() {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    audioCtx ??= new Ctor();
    if (audioCtx.state === 'suspended') void audioCtx.resume();
  } catch {
    audioCtx = null;
  }
}

function beep() {
  if (!audioCtx) return;
  const t0 = audioCtx.currentTime;
  for (const [i, f] of [880, 1175].entries()) {
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = 'sine';
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t0 + i * 0.22);
    g.gain.exponentialRampToValueAtTime(0.25, t0 + i * 0.22 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.22 + 0.18);
    o.connect(g).connect(audioCtx.destination);
    o.start(t0 + i * 0.22);
    o.stop(t0 + i * 0.22 + 0.2);
  }
}

function readSaved(): TimerState {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) ?? 'null');
    if (v && typeof v.endAt === 'number' && v.endAt > Date.now() - 60_000) return v;
  } catch {
    /* ignore */
  }
  return { endAt: null, total: 0, label: '' };
}

export function TimerProvider({ children, sound, vibrate }: { children: ReactNode; sound: boolean; vibrate: boolean }) {
  const [t, setT] = useState<TimerState>(readSaved);
  const [now, setNow] = useState(Date.now());
  const alerted = useRef<number | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(t));
    } catch {
      /* ignore */
    }
  }, [t]);

  useEffect(() => {
    if (t.endAt === null) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [t.endAt]);

  const remaining = t.endAt === null ? 0 : Math.max(0, Math.ceil((t.endAt - now) / 1000));
  const finished = t.endAt !== null && remaining === 0;

  useEffect(() => {
    if (!finished || alerted.current === t.endAt) return;
    alerted.current = t.endAt;
    if (sound) beep();
    if (vibrate) navigator.vibrate?.([180, 90, 180]);
    // Clear the finished banner after a while.
    const id = window.setTimeout(() => setT((s) => (s.endAt === t.endAt ? { endAt: null, total: 0, label: '' } : s)), 20_000);
    return () => window.clearTimeout(id);
  }, [finished, t.endAt, sound, vibrate]);

  const start = useCallback((seconds: number, label: string) => {
    primeAudio();
    setNow(Date.now());
    setT({ endAt: Date.now() + seconds * 1000, total: seconds, label });
  }, []);
  const add = useCallback((seconds: number) => {
    setT((s) => {
      if (s.endAt === null) return s;
      const base = Math.max(s.endAt, Date.now());
      const endAt = Math.max(Date.now(), base + seconds * 1000);
      return { ...s, endAt, total: Math.max(1, s.total + seconds) };
    });
    setNow(Date.now());
  }, []);
  const stop = useCallback(() => setT({ endAt: null, total: 0, label: '' }), []);

  const api = useMemo<TimerApi>(() => ({ ...t, remaining, finished, start, add, stop }), [t, remaining, finished, start, add, stop]);
  return <TimerContext.Provider value={api}>{children}</TimerContext.Provider>;
}

export function useTimer(): TimerApi {
  const v = useContext(TimerContext);
  if (!v) throw new Error('useTimer must be used inside TimerProvider');
  return v;
}

export const fmtClock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
