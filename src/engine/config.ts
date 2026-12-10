import type {
  AutomatonUnitType,
  DropUnitType,
  EnemyType,
  TurretPriority,
  TurretSlotIndex,
  WaveQueueItem,
} from './types';

export const ARENA_WIDTH = 400;
export const ARENA_HEIGHT = 720;
// Fortified wall front face sits at y=608; Grunt bunker sits behind it at y=648
// so even enemies pressed directly against the wall across x=0..400 are squarely
// inside the upper firing hemisphere!
export const WALL_Y = 608;
export const TURRET_ROW_Y = 626;

export const MAIN_TOWER_X = 200;
export const MAIN_TOWER_Y = 648;
export const MAIN_TOWER_MUZZLE_Y = 636;

export const AIM_MIN_DEG = -176;
export const AIM_MAX_DEG = -4;
export const AIM_MIN_RAD = (AIM_MIN_DEG * Math.PI) / 180;
export const AIM_MAX_RAD = (AIM_MAX_DEG * Math.PI) / 180;
export const DEFAULT_AIM_RAD = -Math.PI / 2;

export const MAX_TICK_DT_MS = 50;
export const TURRET_TURN_RATE_RAD_PER_SEC = Math.PI * 3; // 540 deg/s snappy tracking
export const TURRET_FIRE_CONE_RAD = (16 * Math.PI) / 180;

export const MAX_UPGRADE_LEVEL = 100;
export const SAVE_SCHEMA_VERSION = 2;

export interface MultiShotTier {
  readonly cost: number;
  readonly projectileCount: number;
  readonly pierceCount: number;
  readonly label: string;
}

export const MULTI_SHOT_TIERS: readonly MultiShotTier[] = [
  { cost: 250, projectileCount: 2, pierceCount: 0, label: '+1 Bolt (2x)' },
  { cost: 750, projectileCount: 2, pierceCount: 1, label: '+1 Pierce (P1)' },
  { cost: 2000, projectileCount: 3, pierceCount: 1, label: '+1 Bolt (3x)' },
  { cost: 5500, projectileCount: 3, pierceCount: 2, label: '+1 Pierce (P2)' },
  { cost: 14000, projectileCount: 4, pierceCount: 2, label: '+1 Bolt (4x)' },
  { cost: 35000, projectileCount: 4, pierceCount: 3, label: '+1 Pierce (P3)' },
  { cost: 90000, projectileCount: 5, pierceCount: 3, label: '+1 Bolt (5x)' },
  { cost: 220000, projectileCount: 5, pierceCount: 4, label: '+1 Pierce (P4)' },
  { cost: 550000, projectileCount: 6, pierceCount: 4, label: '+1 Bolt (6x)' },
  { cost: 1400000, projectileCount: 7, pierceCount: 5, label: 'OMEGA SALVO (7x / P5)' },
] as const;

export const MAIN_TOWER_CONFIG = {
  baseDamage: 18,
  damagePerLevel: 7,
  baseCooldownMs: 420,
  minCooldownMs: 25, // 40 shots/sec at Lv 100!
  cooldownDecayBase: 0.955,
  baseProjectileSpeed: 540,
  speedPerLevel: 28,
  baseCritChance: 0.05,
  critPerLevel: 0.0086,
  maxCritChance: 0.9,
  baseCritMultiplier: 2.0,
  critMultPer10Levels: 0.25,
  multiShotSpreadRad: 0.065,
} as const;

export const WALL_CONFIG = {
  baseMaxHp: 250,
  hpPerLevel: 85,
  baseArmor: 0,
  armorPerLevel: 3,
  maxArmorSoakRatio: 0.75,
  baseRegenPerSec: 0,
  regenPerLevel: 2.0,
  maxRegenPerSec: 200,
} as const;

export interface TurretArchetypeConfig {
  readonly slotIndex: TurretSlotIndex;
  readonly unitType: AutomatonUnitType;
  readonly displayName: string;
  readonly shortName: string;
  readonly roleSummary: string;
  readonly x: number;
  readonly y: number;
  readonly requiredWave: number;
  readonly unlockCost: number;
  readonly upgradeCostBase: number;
  readonly baseDamage: number;
  readonly damagePerLevel: number;
  readonly baseCooldownMs: number;
  readonly minCooldownMs: number;
  readonly cooldownDecayBase: number;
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
  TurretArchetypeConfig,
  TurretArchetypeConfig,
] = [
  {
    slotIndex: 0,
    unitType: 'scout_marauder',
    displayName: 'Scout Marauder',
    shortName: 'Marauder',
    roleSummary: 'Light Rapid Laser Sentry',
    x: 42,
    y: TURRET_ROW_Y,
    requiredWave: 1,
    unlockCost: 150,
    upgradeCostBase: 40,
    baseDamage: 10,
    damagePerLevel: 4,
    baseCooldownMs: 380,
    minCooldownMs: 32,
    cooldownDecayBase: 0.96,
    baseRange: 230,
    rangePerLevel: 3.5,
    maxRange: 580,
    baseSplashRadius: 0,
    splashRadiusPerDamageLevel: 0,
    projectileSpeed: 640,
    projectileRadius: 3.2,
    pierceCount: 0,
    armorPenetration: 0,
    defaultPriority: 'nearest_to_wall',
  },
  {
    slotIndex: 1,
    unitType: 'grenadier',
    displayName: 'Grenadier Bot',
    shortName: 'Grenadier',
    roleSummary: 'AoE Plasma Mortar',
    x: 98,
    y: TURRET_ROW_Y,
    requiredWave: 3,
    unlockCost: 450,
    upgradeCostBase: 65,
    baseDamage: 18,
    damagePerLevel: 7,
    baseCooldownMs: 920,
    minCooldownMs: 85,
    cooldownDecayBase: 0.962,
    baseRange: 245,
    rangePerLevel: 3.5,
    maxRange: 600,
    baseSplashRadius: 48,
    splashRadiusPerDamageLevel: 1.5,
    projectileSpeed: 420,
    projectileRadius: 5,
    pierceCount: 0,
    armorPenetration: 0,
    defaultPriority: 'nearest_to_wall',
  },
  {
    slotIndex: 2,
    unitType: 'heavy_devastator',
    displayName: 'Heavy Devastator',
    shortName: 'Devastator',
    roleSummary: 'Twin-Linked Hyper Repeater',
    x: 152,
    y: TURRET_ROW_Y,
    requiredWave: 5,
    unlockCost: 1200,
    upgradeCostBase: 110,
    baseDamage: 14,
    damagePerLevel: 5.5,
    baseCooldownMs: 280,
    minCooldownMs: 24,
    cooldownDecayBase: 0.96,
    baseRange: 260,
    rangePerLevel: 3.6,
    maxRange: 620,
    baseSplashRadius: 0,
    splashRadiusPerDamageLevel: 0,
    projectileSpeed: 720,
    projectileRadius: 3.5,
    pierceCount: 0,
    armorPenetration: 0.1,
    defaultPriority: 'nearest_to_wall',
  },
  {
    slotIndex: 3,
    unitType: 'rocket_devastator',
    displayName: 'Rocket Devastator',
    shortName: 'Rocket',
    roleSummary: 'Armor-Piercing Rocket Pods',
    x: 248,
    y: TURRET_ROW_Y,
    requiredWave: 8,
    unlockCost: 3200,
    upgradeCostBase: 180,
    baseDamage: 48,
    damagePerLevel: 16,
    baseCooldownMs: 1050,
    minCooldownMs: 95,
    cooldownDecayBase: 0.962,
    baseRange: 310,
    rangePerLevel: 3.8,
    maxRange: 680,
    baseSplashRadius: 0,
    splashRadiusPerDamageLevel: 0,
    projectileSpeed: 760,
    projectileRadius: 4.5,
    pierceCount: 2,
    armorPenetration: 0.6,
    defaultPriority: 'highest_hp',
  },
  {
    slotIndex: 4,
    unitType: 'hulk_scorcher',
    displayName: 'Hulk Scorcher',
    shortName: 'Scorcher',
    roleSummary: 'Heavy Incendiary Plasma Cannon',
    x: 302,
    y: TURRET_ROW_Y,
    requiredWave: 12,
    unlockCost: 8500,
    upgradeCostBase: 280,
    baseDamage: 74,
    damagePerLevel: 24,
    baseCooldownMs: 760,
    minCooldownMs: 70,
    cooldownDecayBase: 0.962,
    baseRange: 230,
    rangePerLevel: 3.5,
    maxRange: 580,
    baseSplashRadius: 34,
    splashRadiusPerDamageLevel: 1.2,
    projectileSpeed: 560,
    projectileRadius: 6,
    pierceCount: 0,
    armorPenetration: 0.3,
    defaultPriority: 'nearest_to_wall',
  },
  {
    slotIndex: 5,
    unitType: 'shredder_autocannon',
    displayName: 'Shredder Autocannon',
    shortName: 'Shredder',
    roleSummary: 'Quad-Barrel Piercing Vulcan',
    x: 358,
    y: TURRET_ROW_Y,
    requiredWave: 16,
    unlockCost: 22000,
    upgradeCostBase: 450,
    baseDamage: 32,
    damagePerLevel: 12,
    baseCooldownMs: 190,
    minCooldownMs: 20, // 50 shots/sec bullet hose at Lv 100!
    cooldownDecayBase: 0.96,
    baseRange: 330,
    rangePerLevel: 3.8,
    maxRange: 700,
    baseSplashRadius: 0,
    splashRadiusPerDamageLevel: 0,
    projectileSpeed: 840,
    projectileRadius: 4,
    pierceCount: 1,
    armorPenetration: 0.35,
    defaultPriority: 'nearest_to_wall',
  },
] as const;

export interface DropUnitConfig {
  readonly dropType: DropUnitType;
  readonly displayName: string;
  readonly shortName: string;
  readonly roleSummary: string;
  readonly requiredWave: number;
  readonly unlockCost: number;
  readonly upgradeCostBase: number;
  readonly cooldownMs: number;
  readonly defaultDropY: number;
  readonly impactRadius: number;
  readonly impactDamage: number;
  readonly radius: number;
  readonly baseHp: number;
  readonly hpPerLevel: number;
  readonly armor: number;
  readonly baseDamage: number;
  readonly damagePerLevel: number;
  readonly baseCooldownMs: number;
  readonly minCooldownMs: number;
  readonly range: number;
  readonly splashRadius: number;
  readonly armorPenetration: number;
  readonly projectileSpeed: number;
  readonly lifetimeMs: number;
  readonly fabricatesDrones?: boolean;
}

export const DROP_UNIT_CONFIGS: readonly [
  DropUnitConfig,
  DropUnitConfig,
  DropUnitConfig,
  DropUnitConfig,
] = [
  {
    dropType: 'berserker_pod',
    displayName: 'Berserker Drop Pod',
    shortName: 'Berserker',
    roleSummary: 'Mid-field melee/blaster blocker',
    requiredWave: 4,
    unlockCost: 900,
    upgradeCostBase: 140,
    cooldownMs: 22000,
    defaultDropY: 360,
    impactRadius: 56,
    impactDamage: 45,
    radius: 15,
    baseHp: 320,
    hpPerLevel: 90,
    armor: 0.2,
    baseDamage: 26,
    damagePerLevel: 9,
    baseCooldownMs: 360,
    minCooldownMs: 55,
    range: 135,
    splashRadius: 0,
    armorPenetration: 0.15,
    projectileSpeed: 540,
    lifetimeMs: 24000,
  },
  {
    dropType: 'hulk_juggernaut',
    displayName: 'Hulk Juggernaut',
    shortName: 'Juggernaut',
    roleSummary: 'Heavy armored shock-walker',
    requiredWave: 7,
    unlockCost: 2800,
    upgradeCostBase: 260,
    cooldownMs: 34000,
    defaultDropY: 340,
    impactRadius: 78,
    impactDamage: 120,
    radius: 22,
    baseHp: 900,
    hpPerLevel: 240,
    armor: 0.35,
    baseDamage: 62,
    damagePerLevel: 22,
    baseCooldownMs: 560,
    minCooldownMs: 75,
    range: 195,
    splashRadius: 40,
    armorPenetration: 0.3,
    projectileSpeed: 560,
    lifetimeMs: 32000,
  },
  {
    dropType: 'annihilator_tank',
    displayName: 'Annihilator Tank',
    shortName: 'Tank',
    roleSummary: 'Long-range siege artillery tank',
    requiredWave: 11,
    unlockCost: 7500,
    upgradeCostBase: 460,
    cooldownMs: 46000,
    defaultDropY: 400,
    impactRadius: 90,
    impactDamage: 240,
    radius: 24,
    baseHp: 1500,
    hpPerLevel: 380,
    armor: 0.45,
    baseDamage: 145,
    damagePerLevel: 48,
    baseCooldownMs: 850,
    minCooldownMs: 110,
    range: 340,
    splashRadius: 56,
    armorPenetration: 0.65,
    projectileSpeed: 740,
    lifetimeMs: 38000,
  },
  {
    dropType: 'factory_strider',
    displayName: 'Factory Strider',
    shortName: 'Strider',
    roleSummary: 'Titan walker + spawns combat drones',
    requiredWave: 15,
    unlockCost: 20000,
    upgradeCostBase: 820,
    cooldownMs: 62000,
    defaultDropY: 295,
    impactRadius: 115,
    impactDamage: 480,
    radius: 32,
    baseHp: 3400,
    hpPerLevel: 850,
    armor: 0.5,
    baseDamage: 210,
    damagePerLevel: 72,
    baseCooldownMs: 480,
    minCooldownMs: 65,
    range: 360,
    splashRadius: 68,
    armorPenetration: 0.55,
    projectileSpeed: 680,
    lifetimeMs: 48000,
    fabricatesDrones: true,
  },
] as const;

export function getDropConfig(dropType: DropUnitType): DropUnitConfig {
  const found = DROP_UNIT_CONFIGS.find((c) => c.dropType === dropType);
  return found ?? DROP_UNIT_CONFIGS[0];
}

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
    speed: 92,
    damage: 4,
    baseScrap: 3,
    armor: 0,
    radius: 10,
    spawnY: -15,
    attackIntervalMs: 1000,
  },
  shield_breacher: {
    type: 'shield_breacher',
    displayName: 'Shield Breacher',
    baseHp: 165,
    speed: 45,
    damage: 16,
    baseScrap: 9,
    armor: 0.15,
    radius: 16,
    spawnY: -20,
    attackIntervalMs: 1000,
  },
  exo_walker: {
    type: 'exo_walker',
    displayName: 'Exo-Walker',
    baseHp: 105,
    speed: 32,
    damage: 35,
    baseScrap: 15,
    armor: 0.35,
    radius: 20,
    spawnY: -25,
    attackIntervalMs: 1200,
  },
  orbital_commander: {
    type: 'orbital_commander',
    displayName: 'Orbital Commander',
    baseHp: 950,
    speed: 25,
    damage: 80,
    baseScrap: 90,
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
  return 1 + 0.3 * w + 0.055 * w * w;
}

export function getWaveScrapMultiplier(wave: number): number {
  const w = Math.max(1, Math.floor(wave)) - 1;
  return 1 + 0.24 * w + 0.045 * w * w;
}

export function getWaveClearBonus(wave: number): number {
  const safeWave = Math.max(1, Math.floor(wave));
  return Math.round(35 + 22 * safeWave + 4 * safeWave * safeWave);
}

export function getWaveSpawnIntervalMs(wave: number): number {
  const safeWave = Math.max(1, Math.floor(wave));
  return Math.max(260, Math.round(1120 - (safeWave - 1) * 42));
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
