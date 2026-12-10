import {
  DIRECTIVE_CONFIGS,
  DROP_UNIT_CONFIGS,
  MAX_DIRECTIVE_RANK,
  MAX_UPGRADE_LEVEL,
  SAVE_SCHEMA_VERSION,
  TURRET_ARCHETYPES,
  TURRET_EVOLUTIONS,
} from '../engine/config';
import type {
  AutomatonUnitType,
  DirectiveId,
  PersistedDropSlot,
  PersistedProgress,
  PersistedTurretSlot,
  TurretEvolutionId,
  TurretPriority,
} from '../engine/types';

const VALID_PRIORITIES: readonly TurretPriority[] = [
  'nearest_to_wall',
  'lowest_hp',
  'highest_hp',
];

const V1_SLOT_UNIT_ORDER: readonly AutomatonUnitType[] = [
  'grenadier',
  'heavy_devastator',
  'rocket_devastator',
  'hulk_scorcher',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asNonNegativeInt(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.floor(value));
}

function asLevelInt(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(1, Math.min(MAX_UPGRADE_LEVEL, Math.floor(value)));
}

function asPriority(value: unknown, fallback: TurretPriority): TurretPriority {
  if (typeof value === 'string' && VALID_PRIORITIES.includes(value as TurretPriority)) {
    return value as TurretPriority;
  }
  return fallback;
}

export function migratePersistedProgress(raw: unknown): PersistedProgress | null {
  if (!isRecord(raw)) return null;

  const schemaVersion =
    typeof raw.schemaVersion === 'number' && Number.isFinite(raw.schemaVersion)
      ? raw.schemaVersion
      : 1;
  const mainRaw = isRecord(raw.mainTowerUpgrades) ? raw.mainTowerUpgrades : {};
  const wallRaw = isRecord(raw.wallUpgrades) ? raw.wallUpgrades : {};
  const settingsRaw = isRecord(raw.settings) ? raw.settings : {};
  const statsRaw = isRecord(raw.lifetimeStats) ? raw.lifetimeStats : {};
  const rawSlots = Array.isArray(raw.turretSlots) ? raw.turretSlots : [];
  const rawDrops = Array.isArray(raw.dropSlots) ? raw.dropSlots : [];

  const migratedSlots: PersistedTurretSlot[] = TURRET_ARCHETYPES.map((archetype) => {
    // Match by explicit unitType first, or map v1 4-slot indices to their v2 unitType
    const match = rawSlots.find((entry) => {
      if (!isRecord(entry)) return false;
      if (entry.unitType === archetype.unitType) return true;
      if (
        schemaVersion < 2 &&
        typeof entry.slotIndex === 'number' &&
        V1_SLOT_UNIT_ORDER[entry.slotIndex] === archetype.unitType
      ) {
        return true;
      }
      return schemaVersion >= 2 && !entry.unitType && entry.slotIndex === archetype.slotIndex;
    });

    if (!isRecord(match)) {
      return {
        slotIndex: archetype.slotIndex,
        unitType: archetype.unitType,
        isUnlocked: false,
        level: 1,
        damageLevel: 1,
        fireRateLevel: 1,
        rangeLevel: 1,
        targetingPriority: archetype.defaultPriority,
        evolution: null,
      };
    }

    const legacyLevel = asLevelInt(match.level, 1);
    const damageLevel = asLevelInt(match.damageLevel, legacyLevel);
    const fireRateLevel = asLevelInt(match.fireRateLevel, legacyLevel);
    const rangeLevel = asLevelInt(match.rangeLevel, legacyLevel);
    const validEvos = TURRET_EVOLUTIONS[archetype.unitType];
    const evolution: TurretEvolutionId | null =
      typeof match.evolution === 'string' &&
      validEvos.some((e) => e.id === match.evolution)
        ? (match.evolution as TurretEvolutionId)
        : null;

    return {
      slotIndex: archetype.slotIndex,
      unitType: archetype.unitType,
      isUnlocked: Boolean(match.isUnlocked),
      level: damageLevel + fireRateLevel + rangeLevel - 2,
      damageLevel,
      fireRateLevel,
      rangeLevel,
      targetingPriority: asPriority(match.targetingPriority, archetype.defaultPriority),
      evolution,
    };
  });

  const directivesRaw = isRecord(raw.directives) ? raw.directives : {};
  const migratedDirectives: Partial<Record<DirectiveId, number>> = {};
  for (let i = 0; i < DIRECTIVE_CONFIGS.length; i++) {
    const id = DIRECTIVE_CONFIGS[i]!.id;
    const rank = asNonNegativeInt(directivesRaw[id], 0);
    migratedDirectives[id] = Math.min(MAX_DIRECTIVE_RANK, rank);
  }

  const migratedDrops: PersistedDropSlot[] = DROP_UNIT_CONFIGS.map((cfg) => {
    const match = rawDrops.find(
      (entry) => isRecord(entry) && entry.dropType === cfg.dropType,
    );
    if (!isRecord(match)) {
      return {
        dropType: cfg.dropType,
        isUnlocked: false,
        level: 1,
      };
    }
    return {
      dropType: cfg.dropType,
      isUnlocked: Boolean(match.isUnlocked),
      level: asLevelInt(match.level, 1),
    };
  });

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    scrap: asNonNegativeInt(raw.scrap, 0),
    currentWave: Math.max(1, asNonNegativeInt(raw.currentWave, 1)),
    highestWave: asNonNegativeInt(raw.highestWave, 0),
    mainTowerUpgrades: {
      damageLevel: asLevelInt(mainRaw.damageLevel, 1),
      fireRateLevel: asLevelInt(mainRaw.fireRateLevel, 1),
      speedLevel: asLevelInt(mainRaw.speedLevel, 1),
      critLevel: asLevelInt(mainRaw.critLevel, 1),
      multiShotLevel: asNonNegativeInt(mainRaw.multiShotLevel, 0),
    },
    turretSlots: migratedSlots,
    dropSlots: migratedDrops,
    directives: migratedDirectives,
    directivesClaimedCount: asNonNegativeInt(raw.directivesClaimedCount, 0),
    wallUpgrades: {
      levelHp: asLevelInt(wallRaw.levelHp, 1),
      levelArmor: asLevelInt(wallRaw.levelArmor, 1),
      levelRegen: asLevelInt(wallRaw.levelRegen, 1),
    },
    settings: {
      alwaysAutoFire: true,
      soundMuted: Boolean(settingsRaw.soundMuted),
      autoDeployDrops: Boolean(settingsRaw.autoDeployDrops),
    },
    lifetimeStats: {
      lifetimeKills: asNonNegativeInt(statsRaw.lifetimeKills, 0),
      lifetimeScrapEarned: asNonNegativeInt(statsRaw.lifetimeScrapEarned, 0),
      totalShotsFired: asNonNegativeInt(statsRaw.totalShotsFired, 0),
      totalDamageDealt: asNonNegativeInt(statsRaw.totalDamageDealt, 0),
      totalDropsDeployed: asNonNegativeInt(statsRaw.totalDropsDeployed, 0),
    },
    lastSavedAt: asNonNegativeInt(raw.lastSavedAt, Date.now()),
  };
}
