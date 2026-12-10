import { describe, expect, it } from 'vitest';
import { SAVE_SCHEMA_VERSION } from '../engine/config';
import type { PersistedProgress } from '../engine/types';
import { migratePersistedProgress } from './migrations';
import {
  clearSavedProgress,
  exportProgressJson,
  importProgressJson,
  isUsingMemoryFallback,
  loadMigratedProgress,
  saveProgressNow,
} from './saveAdapter';

function makeSampleProgress(): PersistedProgress {
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    scrap: 325,
    currentWave: 4,
    highestWave: 3,
    mainTowerUpgrades: {
      damageLevel: 2,
      fireRateLevel: 1,
      speedLevel: 1,
      critLevel: 1,
      multiShotLevel: 1,
    },
    turretSlots: [
      {
        slotIndex: 0,
        isUnlocked: true,
        level: 2,
        damageLevel: 2,
        fireRateLevel: 1,
        rangeLevel: 1,
        targetingPriority: 'nearest_to_wall',
      },
      {
        slotIndex: 1,
        isUnlocked: false,
        level: 1,
        damageLevel: 1,
        fireRateLevel: 1,
        rangeLevel: 1,
        targetingPriority: 'nearest_to_wall',
      },
      {
        slotIndex: 2,
        isUnlocked: false,
        level: 1,
        damageLevel: 1,
        fireRateLevel: 1,
        rangeLevel: 1,
        targetingPriority: 'highest_hp',
      },
      {
        slotIndex: 3,
        isUnlocked: false,
        level: 1,
        damageLevel: 1,
        fireRateLevel: 1,
        rangeLevel: 1,
        targetingPriority: 'nearest_to_wall',
      },
    ],
    wallUpgrades: {
      levelHp: 2,
      levelArmor: 1,
      levelRegen: 1,
    },
    settings: {
      alwaysAutoFire: false,
      soundMuted: true,
    },
    lifetimeStats: {
      lifetimeKills: 50,
      lifetimeScrapEarned: 500,
      totalShotsFired: 200,
      totalDamageDealt: 2500,
    },
    lastSavedAt: 1700000000000,
  };
}

describe('Persistence layer & memory fallback', () => {
  it('falls back gracefully to in-memory storage when IndexedDB is unavailable', async () => {
    await clearSavedProgress();
    const progress = makeSampleProgress();
    await saveProgressNow(progress);

    expect(isUsingMemoryFallback()).toBe(true);
    const loaded = await loadMigratedProgress();
    expect(loaded).not.toBeNull();
    expect(loaded?.scrap).toBe(325);
    expect(loaded?.currentWave).toBe(4);
    expect(loaded?.settings.soundMuted).toBe(true);

    await clearSavedProgress();
    expect(await loadMigratedProgress()).toBeNull();
  });

  it('migrates legacy single-level turret saves cleanly and handles invalid JSON', () => {
    const legacy = {
      schemaVersion: 0,
      scrap: 120,
      currentWave: 3,
      highestWave: 2,
      mainTowerUpgrades: { damageLevel: 2 },
      turretSlots: [
        { slotIndex: 0, isUnlocked: true, level: 3, targetingPriority: 'lowest_hp' },
      ],
      wallUpgrades: { levelHp: 2 },
      settings: { alwaysAutoFire: true },
      lifetimeStats: { lifetimeKills: 42 },
    };

    const migrated = migratePersistedProgress(legacy);
    expect(migrated).not.toBeNull();
    expect(migrated?.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(migrated?.turretSlots).toHaveLength(4);
    expect(migrated?.turretSlots[0]?.damageLevel).toBe(3);
    expect(migrated?.turretSlots[0]?.fireRateLevel).toBe(3);
    expect(migrated?.turretSlots[0]?.rangeLevel).toBe(3);
    expect(migrated?.turretSlots[0]?.targetingPriority).toBe('lowest_hp');

    const json = exportProgressJson(migrated!);
    const reimported = importProgressJson(json);
    expect(reimported?.scrap).toBe(120);
    expect(importProgressJson('{not valid json')).toBeNull();
  });
});
