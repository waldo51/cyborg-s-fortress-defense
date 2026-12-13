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
  loadMigratedProgressSync,
  saveProgressNow,
} from './saveAdapter';

function makeSampleProgress(): PersistedProgress {
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    scrap: 1450,
    currentWave: 6,
    highestWave: 5,
    mainTowerUpgrades: {
      damageLevel: 12,
      fireRateLevel: 18,
      speedLevel: 5,
      critLevel: 4,
      multiShotLevel: 2,
    },
    turretSlots: [
      {
        slotIndex: 0,
        unitType: 'scout_marauder',
        isUnlocked: true,
        level: 4,
        damageLevel: 2,
        fireRateLevel: 2,
        rangeLevel: 2,
        targetingPriority: 'nearest_to_wall',
      },
    ],
    dropSlots: [
      { dropType: 'berserker_pod', isUnlocked: true, level: 3 },
      { dropType: 'hulk_juggernaut', isUnlocked: false, level: 1 },
      { dropType: 'annihilator_tank', isUnlocked: false, level: 1 },
      { dropType: 'factory_strider', isUnlocked: false, level: 1 },
    ],
    wallUpgrades: {
      levelHp: 4,
      levelArmor: 2,
      levelRegen: 2,
    },
    settings: {
      alwaysAutoFire: true,
      soundMuted: true,
      autoDeployDrops: true,
    },
    directives: {
      ricochet: 2,
      cryo: 1,
    },
    directivesClaimedCount: 3,
    lifetimeStats: {
      lifetimeKills: 150,
      lifetimeScrapEarned: 5200,
      totalShotsFired: 1200,
      totalDamageDealt: 32500,
      totalDropsDeployed: 4,
    },
    lastSavedAt: 1700000000000,
  };
}

describe('Persistence layer, sync mirror & v1->v2 migration', () => {
  it('saves synchronously to mirror/fallback when IndexedDB is unavailable and hydrates instantly', async () => {
    await clearSavedProgress();
    const progress = makeSampleProgress();
    await saveProgressNow(progress);

    expect(isUsingMemoryFallback()).toBe(true);
    const syncLoaded = loadMigratedProgressSync();
    expect(syncLoaded?.scrap).toBe(1450);
    expect(syncLoaded?.mainTowerUpgrades.fireRateLevel).toBe(18);
    expect(syncLoaded?.dropSlots[0]?.isUnlocked).toBe(true);
    expect(syncLoaded?.dropSlots[0]?.level).toBe(3);

    const asyncLoaded = await loadMigratedProgress();
    expect(asyncLoaded?.currentWave).toBe(6);

    await clearSavedProgress();
    expect(await loadMigratedProgress()).toBeNull();
  });

  it('migrates v1 4-slot saves cleanly into v2 6-slot + 4-drop schema', () => {
    const legacyV1 = {
      schemaVersion: 1,
      scrap: 320,
      currentWave: 4,
      highestWave: 3,
      mainTowerUpgrades: { damageLevel: 5 },
      turretSlots: [
        // In v1, slot 0 was Grenadier Bot; in v2, Grenadier is slot 1
        { slotIndex: 0, isUnlocked: true, level: 3, targetingPriority: 'lowest_hp' },
      ],
      wallUpgrades: { levelHp: 2 },
      settings: { alwaysAutoFire: true },
      lifetimeStats: { lifetimeKills: 42 },
    };

    const migrated = migratePersistedProgress(legacyV1);
    expect(migrated).not.toBeNull();
    expect(migrated?.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(migrated?.turretSlots).toHaveLength(6);
    expect(migrated?.dropSlots).toHaveLength(4);
    expect(migrated?.turretSlots[1]?.unitType).toBe('grenadier');
    expect(migrated?.turretSlots[1]?.isUnlocked).toBe(true);
    expect(migrated?.turretSlots[1]?.damageLevel).toBe(3);
    expect(migrated?.turretSlots[1]?.targetingPriority).toBe('lowest_hp');

    const json = exportProgressJson(migrated!);
    const reimported = importProgressJson(json);
    expect(reimported?.scrap).toBe(320);
    expect(importProgressJson('{not valid json')).toBeNull();
  });

  it('migrates frozen v2 and v3 (poc-final) save snapshots without losing upgrades, directives, or evolutions', () => {
    const frozenV2 = {
      schemaVersion: 2,
      scrap: 8400,
      currentWave: 12,
      highestWave: 11,
      mainTowerUpgrades: {
        damageLevel: 15,
        fireRateLevel: 22,
        speedLevel: 8,
        critLevel: 6,
        multiShotLevel: 3,
      },
      turretSlots: [
        {
          slotIndex: 0,
          unitType: 'scout_marauder',
          isUnlocked: true,
          level: 10,
          damageLevel: 4,
          fireRateLevel: 4,
          rangeLevel: 4,
          targetingPriority: 'nearest_to_wall',
        },
      ],
      dropSlots: [
        { dropType: 'berserker_pod', isUnlocked: true, level: 4 },
        { dropType: 'hulk_juggernaut', isUnlocked: true, level: 2 },
      ],
      wallUpgrades: { levelHp: 5, levelArmor: 3, levelRegen: 2 },
      settings: { alwaysAutoFire: true, soundMuted: false },
      lifetimeStats: {
        lifetimeKills: 610,
        lifetimeScrapEarned: 29000,
        totalShotsFired: 9400,
        totalDamageDealt: 184000,
        totalDropsDeployed: 11,
      },
      lastSavedAt: 1730000000000,
    };

    const migratedV2 = migratePersistedProgress(frozenV2);
    expect(migratedV2?.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(migratedV2?.scrap).toBe(8400);
    expect(migratedV2?.turretSlots[0]?.isUnlocked).toBe(true);
    expect(migratedV2?.dropSlots[1]?.level).toBe(2);
    expect(migratedV2?.directivesClaimedCount).toBe(0);

    const frozenV3PocFinal = {
      ...frozenV2,
      schemaVersion: 3,
      turretSlots: [
        {
          ...frozenV2.turretSlots[0],
          evolution: 'ricochet_carbine',
        },
      ],
      directives: { ricochet: 2, chain_arc: 1 },
      directivesClaimedCount: 2,
      settings: { alwaysAutoFire: true, soundMuted: false, autoDeployDrops: true },
    };

    const migratedV3 = migratePersistedProgress(frozenV3PocFinal);
    expect(migratedV3?.turretSlots[0]?.evolution).toBe('ricochet_carbine');
    expect(migratedV3?.directives?.ricochet).toBe(2);
    expect(migratedV3?.directives?.chain_arc).toBe(1);
    expect(migratedV3?.directivesClaimedCount).toBe(2);
    expect(migratedV3?.settings.autoDeployDrops).toBe(true);
  });
});
