import type { AppState } from '../types';
import { createInitialState } from '../data/seed';
import { migrate } from './backup';

/**
 * Browser-local persistence.
 *
 * Everything lives in this browser's localStorage (progress photos live in
 * IndexedDB, see photos.ts). Nothing is sent to a server. Data is NOT synced
 * between devices or browsers and is lost if site data is cleared, so the app
 * prompts for regular JSON backups.
 */

export const STORAGE_KEY = 'strength-recovery:state';
export const PRE_RESTORE_KEY = 'strength-recovery:pre-restore';
/** Copy of the saved data taken just before a schema upgrade. */
export const PRE_UPGRADE_KEY = 'strength-recovery:pre-upgrade';

function storage(): Storage | null {
  try {
    const s = window.localStorage;
    const probe = '__sr_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

export interface LoadResult {
  state: AppState;
  available: boolean;
  recovered?: string;
  upgraded?: boolean;
}

export function loadState(): LoadResult {
  const s = storage();
  if (!s) return { state: createInitialState(), available: false };
  const raw = s.getItem(STORAGE_KEY);
  if (!raw) return { state: createInitialState(), available: true };
  try {
    const parsed = JSON.parse(raw);
    const before = typeof parsed?.schemaVersion === 'number' ? parsed.schemaVersion : 1;
    const state = migrate(parsed);
    const upgraded = before < state.schemaVersion;
    if (upgraded) {
      try {
        s.setItem(PRE_UPGRADE_KEY, JSON.stringify({ savedAt: new Date().toISOString(), state: parsed }));
      } catch {
        /* storage full: the upgrade still keeps every log */
      }
      saveState(state);
    }
    return { state, available: true, upgraded };
  } catch (e) {
    // Keep the unreadable copy so nothing is silently destroyed.
    try {
      s.setItem(`${STORAGE_KEY}:unreadable:${Date.now()}`, raw);
    } catch {
      /* storage full: nothing more we can do */
    }
    return {
      state: createInitialState(),
      available: true,
      recovered: e instanceof Error ? e.message : 'Saved data could not be read.',
    };
  }
}

export function saveState(state: AppState): { ok: true } | { ok: false; error: string } {
  const s = storage();
  if (!s) return { ok: false, error: 'Browser storage is unavailable (private browsing or blocked site data).' };
  try {
    s.setItem(STORAGE_KEY, JSON.stringify(state));
    return { ok: true };
  } catch (e) {
    const quota = e instanceof DOMException && (e.name === 'QuotaExceededError' || e.code === 22);
    return { ok: false, error: quota ? 'Browser storage is full. Download a backup, then remove old photos or data.' : 'Saving failed.' };
  }
}

export function keepPreRestoreCopy(state: AppState) {
  try {
    window.localStorage.setItem(PRE_RESTORE_KEY, JSON.stringify({ savedAt: new Date().toISOString(), state }));
  } catch {
    /* best effort */
  }
}

export function readPreRestoreCopy(): { savedAt: string; state: AppState } | null {
  try {
    const raw = window.localStorage.getItem(PRE_RESTORE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw);
    return { savedAt: v.savedAt, state: migrate(v.state) };
  } catch {
    return null;
  }
}

export interface StorageInfo {
  usedBytes: number | null;
  quotaBytes: number | null;
  persisted: boolean | null;
}

export async function storageInfo(): Promise<StorageInfo> {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  let usedBytes: number | null = null;
  let quotaBytes: number | null = null;
  let persisted: boolean | null = null;
  try {
    if (nav?.storage?.estimate) {
      const est = await nav.storage.estimate();
      usedBytes = est.usage ?? null;
      quotaBytes = est.quota ?? null;
    }
    if (nav?.storage?.persisted) persisted = await nav.storage.persisted();
  } catch {
    /* unsupported */
  }
  return { usedBytes, quotaBytes, persisted };
}

/** Ask the browser not to evict this site's data under storage pressure. */
export async function requestPersistence(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
