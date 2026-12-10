import { SAVE_SCHEMA_VERSION, TURRET_ARCHETYPES } from '../engine/config';
import type {
  PersistedProgress,
  PersistedTurretSlot,
  TurretPriority,
  TurretSlotIndex,
} from '../engine/types';

const VALID_PRIORITIES: readonly TurretPriority[] = [
  'nearest_to_wall',
  'lowest_hp',
  'highest_hp',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asNonNegativeInt(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.floor(value));
}

function asPositiveInt(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(1, Math.floor(value));
}

function asPriority(value: unknown, fallback: TurretPriority): TurretPriority {
  if (typeof value === 'string' && VALID_PRIORITIES.includes(value as TurretPriority)) {
    return value as TurretPriority;
  }
  return fallback;
}

export function migratePersistedProgress(raw: unknown): PersistedProgress | null {
  if (!isRecord(raw)) return null;

  const mainRaw = isRecord(raw.mainTowerUpgrades) ? raw.mainTowerUpgrades : {};
  const wallRaw = isRecord(raw.wallUpgrades) ? raw.wallUpgrades : {};
  const settingsRaw = isRecord(raw.settings) ? raw.settings : {};
  const statsRaw = isRecord(raw.lifetimeStats) ? raw.lifetimeStats : {};
  const rawSlots = Array.isArray(raw.turretSlots) ? raw.turretSlots : [];

  const migratedSlots: PersistedTurretSlot[] = ([0, 1, 2, 3] as TurretSlotIndex[]).map(
    (slotIndex) => {
      const archetype = TURRET_ARCHETYPES[slotIndex];
      const match = rawSlots.find(
        (entry) => isRecord(entry) && entry.slotIndex === slotIndex,
      );

      if (!isRecord(match)) {
        return {
          slotIndex,
          isUnlocked: false,
          level: 1,
          damageLevel: 1,
          fireRateLevel: 1,
          rangeLevel: 1,
          targetingPriority: archetype.defaultPriority,
        };
      }

      const legacyLevel = asPositiveInt(match.level, 1);
      const damageLevel = asPositiveInt(match.damageLevel, legacyLevel);
      const fireRateLevel = asPositiveInt(match.fireRateLevel, legacyLevel);
      const rangeLevel = asPositiveInt(match.rangeLevel, legacyLevel);

      return {
        slotIndex,
        isUnlocked: Boolean(match.isUnlocked),
        level: damageLevel + fireRateLevel + rangeLevel - 2,
        damageLevel,
        fireRateLevel,
        rangeLevel,
        targetingPriority: asPriority(match.targetingPriority, archetype.defaultPriority),
      };
    },
  );

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    scrap: asNonNegativeInt(raw.scrap, 0),
    currentWave: asPositiveInt(raw.currentWave, 1),
    highestWave: asNonNegativeInt(raw.highestWave, 0),
    mainTowerUpgrades: {
      damageLevel: asPositiveInt(mainRaw.damageLevel, 1),
      fireRateLevel: asPositiveInt(mainRaw.fireRateLevel, 1),
      speedLevel: asPositiveInt(mainRaw.speedLevel, 1),
      critLevel: asPositiveInt(mainRaw.critLevel, 1),
      multiShotLevel: asNonNegativeInt(mainRaw.multiShotLevel, 0),
    },
    turretSlots: migratedSlots,
    wallUpgrades: {
      levelHp: asPositiveInt(wallRaw.levelHp, 1),
      levelArmor: asPositiveInt(wallRaw.levelArmor, 1),
      levelRegen: asPositiveInt(wallRaw.levelRegen, 1),
    },
    settings: {
      alwaysAutoFire: Boolean(settingsRaw.alwaysAutoFire),
      soundMuted: Boolean(settingsRaw.soundMuted),
    },
    lifetimeStats: {
      lifetimeKills: asNonNegativeInt(statsRaw.lifetimeKills, 0),
      lifetimeScrapEarned: asNonNegativeInt(statsRaw.lifetimeScrapEarned, 0),
      totalShotsFired: asNonNegativeInt(statsRaw.totalShotsFired, 0),
      totalDamageDealt: asNonNegativeInt(statsRaw.totalDamageDealt, 0),
    },
    lastSavedAt: asNonNegativeInt(raw.lastSavedAt, Date.now()),
  };
}
