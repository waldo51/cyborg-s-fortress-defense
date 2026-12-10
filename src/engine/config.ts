import type {
  AutomatonUnitType,
  EnemyType,
  TurretPriority,
  TurretSlotIndex,
  WaveQueueItem,
} from './types';

export const ARENA_WIDTH = 400;
export const ARENA_HEIGHT = 720;
export const WALL_Y = 620;

export const MAIN_TOWER_X = 200;
export const MAIN_TOWER_Y = 620;

export const AIM_MIN_DEG = -170;
export const AIM_MAX_DEG = -10;
export const AIM_MIN_RAD = (AIM_MIN_DEG * Math.PI) / 180;
export const AIM_MAX_RAD = (AIM_MAX_DEG * Math.PI) / 180;
export const DEFAULT_AIM_RAD = -Math.PI / 2;

export const MAX_TICK_DT_MS = 50;
export const TURRET_TURN_RATE_RAD_PER_SEC = Math.PI * 2; // 360 deg/s
export const TURRET_FIRE_CONE_RAD = (14 * Math.PI) / 180;

export const SAVE_SCHEMA_VERSION = 1;

export interface MultiShotTier {
  readonly cost: number;
  readonly projectileCount: number;
  readonly pierceCount: number;
  readonly label: string;
}

export const MULTI_SHOT_TIERS: readonly MultiShotTier[] = [
  { cost: 150, projectileCount: 2, pierceCount: 0, label: '+1 Laser Bolt (2x)' },
  { cost: 300, projectileCount: 2, pierceCount: 1, label: '+1 Pierce (1x)' },
  { cost: 500, projectileCount: 3, pierceCount: 1, label: '+1 Laser Bolt (3x)' },
  { cost: 800, projectileCount: 4, pierceCount: 1, label: '+1 Laser Bolt (4x)' },
  { cost: 1200, projectileCount: 4, pierceCount: 2, label: '+1 Pierce (2x)' },
] as const;

export const MAIN_TOWER_CONFIG = {
  baseDamage: 18,
  damagePerLevel: 6,
  baseCooldownMs: 400,
  cooldownReductionPerLevel: 18,
  minCooldownMs: 90,
  baseProjectileSpeed: 550,
  speedPerLevel: 45,
  baseCritChance: 0.05,
  critPerLevel: 0.025,
  maxCritChance: 0.6,
  critMultiplier: 2,
  multiShotSpreadRad: 0.08,
} as const;

export const WALL_CONFIG = {
  baseMaxHp: 250,
  hpPerLevel: 60,
  baseArmor: 0,
  armorPerLevel: 2,
  maxArmorSoakRatio: 0.7,
  baseRegenPerSec: 0,
  regenPerLevel: 1.5,
  maxRegenPerSec: 25,
} as const;

export interface TurretArchetypeConfig {
  readonly slotIndex: TurretSlotIndex;
  readonly unitType: AutomatonUnitType;
  readonly displayName: string;
  readonly shortName: string;
  readonly roleSummary: string;
  readonly x: number;
  readonly y: number;
  readonly unlockCost: number;
  readonly baseDamage: number;
  readonly damagePerLevel: number;
  readonly baseCooldownMs: number;
  readonly cooldownReductionPerLevel: number;
  readonly minCooldownMs: number;
  readonly baseRange: number;
  readonly rangePerLevel: number;
  readonly maxRange: number;
  readonly baseSplashRadius: number;
  readonly splashRadiusPerDamageLevel: number;
  readonly projectileSpeed: number;
  readonly projectileRadius: number;
  readonly pierceCount: number;
  readonly armorPenetration: number;
  readonly defaultPriority: TurretPriority;
}

export const TURRET_ARCHETYPES: readonly [
  TurretArchetypeConfig,
  TurretArchetypeConfig,
  TurretArchetypeConfig,
  TurretArchetypeConfig,
] = [
  {
    slotIndex: 0,
    unitType: 'grenadier',
    displayName: 'Grenadier Bot',
    shortName: 'Grenadier',
    roleSummary: 'AoE Plasma Grenades',
    x: 70,
    y: WALL_Y,
    unlockCost: 75,
    baseDamage: 14,
    damagePerLevel: 5,
    baseCooldownMs: 900,
    cooldownReductionPerLevel: 35,
    minCooldownMs: 280,
    baseRange: 220,
    rangePerLevel: 16,
    maxRange: 380,
    baseSplashRadius: 48,
    splashRadiusPerDamageLevel: 4,
    projectileSpeed: 380,
    projectileRadius: 5,
    pierceCount: 0,
    armorPenetration: 0,
    defaultPriority: 'nearest_to_wall',
  },
  {
    slotIndex: 1,
    unitType: 'heavy_devastator',
    displayName: 'Heavy Devastator',
    shortName: 'Devastator',
    roleSummary: 'Rapid Twin Laser Repeater',
    x: 135,
    y: WALL_Y,
    unlockCost: 200,
    baseDamage: 9,
    damagePerLevel: 3,
    baseCooldownMs: 320,
    cooldownReductionPerLevel: 16,
    minCooldownMs: 120,
    baseRange: 210,
    rangePerLevel: 15,
    maxRange: 360,
    baseSplashRadius: 0,
    splashRadiusPerDamageLevel: 0,
    projectileSpeed: 640,
    projectileRadius: 3.5,
    pierceCount: 0,
    armorPenetration: 0,
    defaultPriority: 'nearest_to_wall',
  },
  {
    slotIndex: 2,
    unitType: 'rocket_devastator',
    displayName: 'Rocket Devastator',
    shortName: 'Rocket',
    roleSummary: 'Armor-Piercing Rockets',
    x: 265,
    y: WALL_Y,
    unlockCost: 450,
    baseDamage: 34,
    damagePerLevel: 10,
    baseCooldownMs: 1050,
    cooldownReductionPerLevel: 45,
    minCooldownMs: 350,
    baseRange: 280,
    rangePerLevel: 18,
    maxRange: 420,
    baseSplashRadius: 0,
    splashRadiusPerDamageLevel: 0,
    projectileSpeed: 680,
    projectileRadius: 4.5,
    pierceCount: 1,
    armorPenetration: 0.5,
    defaultPriority: 'highest_hp',
  },
  {
    slotIndex: 3,
    unitType: 'hulk_scorcher',
    displayName: 'Hulk Scorcher',
    shortName: 'Scorcher',
    roleSummary: 'Heavy Close-Range Plasma',
    x: 330,
    y: WALL_Y,
    unlockCost: 800,
    baseDamage: 52,
    damagePerLevel: 14,
    baseCooldownMs: 780,
    cooldownReductionPerLevel: 32,
    minCooldownMs: 260,
    baseRange: 175,
    rangePerLevel: 14,
    maxRange: 320,
    baseSplashRadius: 26,
    splashRadiusPerDamageLevel: 2,
    projectileSpeed: 500,
    projectileRadius: 6,
    pierceCount: 0,
    armorPenetration: 0.25,
    defaultPriority: 'nearest_to_wall',
  },
] as const;

export interface EnemyBlueprint {
  readonly type: EnemyType;
  readonly displayName: string;
  readonly baseHp: number;
  readonly speed: number;
  readonly damage: number;
  readonly baseScrap: number;
  readonly armor: number;
  readonly radius: number;
  readonly spawnY: number;
  readonly attackIntervalMs: number;
}

export const ENEMY_BLUEPRINTS: Record<EnemyType, EnemyBlueprint> = {
  drop_trooper: {
    type: 'drop_trooper',
    displayName: 'Drop Trooper',
    baseHp: 35,
    speed: 95,
    damage: 4,
    baseScrap: 2,
    armor: 0,
    radius: 10,
    spawnY: -15,
    attackIntervalMs: 1000,
  },
  shield_breacher: {
    type: 'shield_breacher',
    displayName: 'Shield Breacher',
    baseHp: 160,
    speed: 45,
    damage: 16,
    baseScrap: 6,
    armor: 0.15,
    radius: 16,
    spawnY: -20,
    attackIntervalMs: 1000,
  },
  exo_walker: {
    type: 'exo_walker',
    displayName: 'Exo-Walker',
    baseHp: 90,
    speed: 32,
    damage: 35,
    baseScrap: 10,
    armor: 0.35,
    radius: 20,
    spawnY: -25,
    attackIntervalMs: 1200,
  },
  orbital_commander: {
    type: 'orbital_commander',
    displayName: 'Orbital Commander',
    baseHp: 900,
    speed: 25,
    damage: 80,
    baseScrap: 60,
    armor: 0.4,
    radius: 28,
    spawnY: -35,
    attackIntervalMs: 1500,
  },
};

export function getWaveBaseEnemyCount(wave: number): number {
  const safeWave = Math.max(1, Math.floor(wave));
  return Math.floor(8 + 4 * Math.pow(safeWave, 1.15));
}

export function getWaveHpMultiplier(wave: number): number {
  const w = Math.max(1, Math.floor(wave)) - 1;
  return 1 + 0.28 * w + 0.04 * w * w;
}

export function getWaveScrapMultiplier(wave: number): number {
  const w = Math.max(1, Math.floor(wave)) - 1;
  return 1 + 0.12 * w;
}

export function getWaveClearBonus(wave: number): number {
  const safeWave = Math.max(1, Math.floor(wave));
  return 25 + 15 * safeWave;
}

export function getWaveSpawnIntervalMs(wave: number): number {
  const safeWave = Math.max(1, Math.floor(wave));
  return Math.max(380, Math.round(1150 - (safeWave - 1) * 45));
}

export function buildWaveSpawnQueue(wave: number): WaveQueueItem[] {
  const safeWave = Math.max(1, Math.floor(wave));
  const totalBase = getWaveBaseEnemyCount(safeWave);
  const baseDelay = getWaveSpawnIntervalMs(safeWave);
  const queue: WaveQueueItem[] = [];

  if (safeWave === 1) {
    for (let i = 0; i < totalBase; i++) {
      queue.push({ enemyType: 'drop_trooper', spawnDelayMs: baseDelay });
    }
  } else if (safeWave <= 3) {
    // 70% Drop Troopers, 30% Shield Breachers, deterministically interleaved
    const breacherCount = Math.round(totalBase * 0.3);
    let breachersPlaced = 0;
    for (let i = 0; i < totalBase; i++) {
      const targetBreachers = Math.floor(((i + 1) * breacherCount) / totalBase);
      if (targetBreachers > breachersPlaced) {
        breachersPlaced++;
        queue.push({
          enemyType: 'shield_breacher',
          spawnDelayMs: Math.round(baseDelay * 1.15),
        });
      } else {
        queue.push({ enemyType: 'drop_trooper', spawnDelayMs: baseDelay });
      }
    }
  } else {
    // Wave 4+: 55% Drop Troopers, 25% Shield Breachers, 20% Exo-Walkers
    const breacherCount = Math.round(totalBase * 0.25);
    const walkerCount = Math.round(totalBase * 0.2);
    let breachersPlaced = 0;
    let walkersPlaced = 0;

    for (let i = 0; i < totalBase; i++) {
      const targetWalkers = Math.floor(((i + 1) * walkerCount) / totalBase);
      const targetBreachers = Math.floor(((i + 1) * breacherCount) / totalBase);
      if (targetWalkers > walkersPlaced) {
        walkersPlaced++;
        queue.push({
          enemyType: 'exo_walker',
          spawnDelayMs: Math.round(baseDelay * 1.3),
        });
      } else if (targetBreachers > breachersPlaced) {
        breachersPlaced++;
        queue.push({
          enemyType: 'shield_breacher',
          spawnDelayMs: Math.round(baseDelay * 1.15),
        });
      } else {
        queue.push({ enemyType: 'drop_trooper', spawnDelayMs: baseDelay });
      }
    }
  }

  if (safeWave % 5 === 0) {
    queue.push({
      enemyType: 'orbital_commander',
      spawnDelayMs: Math.round(baseDelay * 1.8),
    });
  }

  return queue;
}
