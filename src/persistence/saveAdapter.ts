import type { PersistedProgress } from '../engine/types';
import {
  clearProgress,
  isUsingMemoryFallback,
  loadLocalMirrorSync,
  loadProgress,
  saveProgress,
  saveProgressSyncMirror,
} from './db';
import { migratePersistedProgress } from './migrations';

export { isUsingMemoryFallback, saveProgressSyncMirror };

export function loadMigratedProgressSync(): PersistedProgress | null {
  const raw = loadLocalMirrorSync();
  if (raw === null || raw === undefined) return null;
  return migratePersistedProgress(raw);
}

export async function loadMigratedProgress(): Promise<PersistedProgress | null> {
  const raw = await loadProgress();
  if (raw === null || raw === undefined) return null;
  return migratePersistedProgress(raw);
}

export async function saveProgressNow(progress: PersistedProgress): Promise<void> {
  await saveProgress(progress);
}

export async function clearSavedProgress(): Promise<void> {
  await clearProgress();
}

export function exportProgressJson(progress: PersistedProgress): string {
  return JSON.stringify(progress, null, 2);
}

export function importProgressJson(jsonText: string): PersistedProgress | null {
  try {
    const parsed: unknown = JSON.parse(jsonText);
    return migratePersistedProgress(parsed);
  } catch {
    return null;
  }
}
