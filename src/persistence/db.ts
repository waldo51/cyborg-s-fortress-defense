import type { PersistedProgress } from '../engine/types';

const DB_NAME = 'wall-defense-db';
const DB_VERSION = 1;
const STORE_SAVE = 'saveState';
const STORE_SETTINGS = 'settings';
const KEY_PRIMARY = 'primary';
const KEY_USER = 'user';

export interface UserSettingsRecord {
  alwaysAutoFire: boolean;
  soundMuted: boolean;
}

let memorySaveFallback: PersistedProgress | null = null;
let memorySettingsFallback: UserSettingsRecord | null = null;
let usingMemoryFallback = false;

export function isUsingMemoryFallback(): boolean {
  return usingMemoryFallback;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB not supported in this environment'));
      return;
    }

    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (error) {
      reject(error);
      return;
    }

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_SAVE)) {
        db.createObjectStore(STORE_SAVE);
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function saveProgress(progress: PersistedProgress): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_SAVE, STORE_SETTINGS], 'readwrite');
      tx.objectStore(STORE_SAVE).put(progress, KEY_PRIMARY);
      tx.objectStore(STORE_SETTINGS).put(progress.settings, KEY_USER);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
    });
    db.close();
    usingMemoryFallback = false;
  } catch (error) {
    usingMemoryFallback = true;
    memorySaveFallback = structuredClone(progress);
    memorySettingsFallback = { ...progress.settings };
    if (typeof console !== 'undefined') {
      console.warn('[Persistence] IndexedDB unavailable; using in-memory fallback', error);
    }
  }
}

export async function loadProgress(): Promise<unknown> {
  try {
    const db = await openDB();
    const result = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(STORE_SAVE, 'readonly');
      const req = tx.objectStore(STORE_SAVE).get(KEY_PRIMARY);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB read failed'));
    });
    db.close();
    usingMemoryFallback = false;
    return result;
  } catch {
    usingMemoryFallback = true;
    return memorySaveFallback ? structuredClone(memorySaveFallback) : null;
  }
}

export async function clearProgress(): Promise<void> {
  memorySaveFallback = null;
  memorySettingsFallback = null;
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_SAVE, STORE_SETTINGS], 'readwrite');
      tx.objectStore(STORE_SAVE).delete(KEY_PRIMARY);
      tx.objectStore(STORE_SETTINGS).delete(KEY_USER);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB clear failed'));
    });
    db.close();
  } catch {
    usingMemoryFallback = true;
  }
}

export async function loadUserSettings(): Promise<UserSettingsRecord | null> {
  try {
    const db = await openDB();
    const result = await new Promise<UserSettingsRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_SETTINGS, 'readonly');
      const req = tx.objectStore(STORE_SETTINGS).get(KEY_USER);
      req.onsuccess = () => resolve((req.result as UserSettingsRecord | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error('Settings read failed'));
    });
    db.close();
    return result;
  } catch {
    return memorySettingsFallback ? { ...memorySettingsFallback } : null;
  }
}
