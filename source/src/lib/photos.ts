/**
 * Progress photos are stored on this device only, in IndexedDB (localStorage is
 * too small for images). Images are downscaled before saving.
 */

const DB_NAME = 'strength-recovery-photos';
const STORE = 'photos';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Photo storage is not available in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open photo storage.'));
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Photo storage error.'));
    t.oncomplete = () => db.close();
  });
}

export const putPhoto = (id: string, dataUrl: string) => tx('readwrite', (s) => s.put(dataUrl, id)).then(() => undefined);
export const getPhoto = (id: string) => tx<string | undefined>('readonly', (s) => s.get(id) as IDBRequest<string | undefined>);
export const deletePhoto = (id: string) => tx('readwrite', (s) => s.delete(id)).then(() => undefined);
export const clearPhotos = () => tx('readwrite', (s) => s.clear()).then(() => undefined);

export async function getPhotos(ids: string[]): Promise<{ id: string; dataUrl: string }[]> {
  const out: { id: string; dataUrl: string }[] = [];
  for (const id of ids) {
    try {
      const d = await getPhoto(id);
      if (d) out.push({ id, dataUrl: d });
    } catch {
      /* skip unreadable */
    }
  }
  return out;
}

/** Read an image file and downscale it to a JPEG data URL (max 1080 px on the long edge). */
export function fileToScaledDataUrl(file: File, maxEdge = 1080, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error('Could not process the image.'));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('That file could not be read as an image.'));
    };
    img.src = url;
  });
}
