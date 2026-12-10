import type { PersistedProgress } from '../engine/types';
import {
  clearProgress,
  isUsingMemoryFallback,
  loadProgress,
  saveProgress,
} from './db';
import { migratePersistedProgress } from './migrations';

let pendingTimer: ReturnType<typeof setTimeout> | null = null;
let latestQueued: PersistedProgress | null = null;

export { isUsingMemoryFallback };

export async function loadMigratedProgress(): Promise<PersistedProgress | null> {
  const raw = await loadProgress();
  if (raw === null || raw === undefined) return null;
  return migratePersistedProgress(raw);
}

export async function saveProgressNow(progress: PersistedProgress): Promise<void> {
  if (pendingTimer !== null) {
    clearTimeout(pendingTimer);
    pendingTimer = null;
  }
  latestQueued = null;
  await saveProgress(progress);
}

export function saveProgressDebounced(
  progress: PersistedProgress,
  delayMs = 200,
): void {
  latestQueued = progress;
  if (pendingTimer !== null) {
    clearTimeout(pendingTimer);
  }
  pendingTimer = setTimeout(() => {
    pendingTimer = null;
    if (latestQueued) {
      const toWrite = latestQueued;
      latestQueued = null;
      void saveProgress(toWrite);
    }
  }, delayMs);
}

export async function clearSavedProgress(): Promise<void> {
  if (pendingTimer !== null) {
    clearTimeout(pendingTimer);
    pendingTimer = null;
  }
  latestQueued = null;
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
