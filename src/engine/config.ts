import type {
  AutomatonUnitType,
  DirectiveId,
  DropUnitType,
  EnemyType,
  PlanetSectorId,
  SpeedMultiplier,
  StratagemArrow,
  StratagemId,
  TurretEvolutionId,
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
export const MAX_SIM_SUBSTEP_MS = 50;
export const SPEED_MULTIPLIERS: readonly SpeedMultiplier[] = [1, 2, 3, 5] as const;
export const TURRET_TURN_RATE_RAD_PER_SEC = Math.PI * 3; // 540 deg/s snappy tracking
export const TURRET_FIRE_CONE_RAD = (16 * Math.PI) / 180;

export const MAX_UPGRADE_LEVEL = 100;
export const MAX_DIRECTIVE_RANK = 5;
export const DIRECTIVE_WAVE_INTERVAL = 5;
export const TURRET_EVOLUTION_REQUIRED_LEVEL = 10;
export const SAVE_SCHEMA_VERSION = 3;

export const DETECTOR_MIN_RAD = (-145 * Math.PI) / 180;
export const DETECTOR_MAX_RAD = (-35 * Math.PI) / 180;
export const DETECTOR_SWEEP_SPEED_RAD_PER_SEC = 0.42;
export const DETECTOR_HALF_CONE_RAD = (9 * Math.PI) / 180;
export const DETECTOR_CRIT_BONUS = 0.25;

export const ENEMY_BEACON_CONFIG = {
  maxActiveBeacons: 2,
  hellpodMinWave: 2,
  eagleMinWave: 3,
  radius: 16,
  hellpodCountdownMs: 3400,
  eagleCountdownMs: 3600,
  hellpodBaseHp: 65,
  eagleBaseHp: 85,
  hellpodBaseBounty: 14,
  eagleBaseBounty: 22,
  eagleWallBaseDamage: 38,
  eagleUnitBaseDamage: 120,
} as const;

export const STRATAGEM_MAX_CHARGE = 100;
export const STRATAGEM_INITIAL_CHARGE = 40;
export const STRATAGEM_OVERCHARGE_REFUND = 25;

export interface StratagemConfig {
  readonly id: StratagemId;
  readonly name: string;
  readonly shortName: string;
  readonly code: readonly [
    StratagemArrow,
    StratagemArrow,
    StratagemArrow,
    StratagemArrow,
  ];
  readonly standardSummary: string;
  readonly overchargeSummary: string;
}

export const STRATAGEM_CONFIGS: readonly [
  StratagemConfig,
  StratagemConfig,
  StratagemConfig,
] = [
  {
    id: 'orbital_barrage',
    name: '380mm Orbital Barrage',
    shortName: '380mm',
    code: ['R', 'D', 'U', 'U'],
    standardSummary: '6 staggered artillery shells across hostile formations.',
    overchargeSummary: '11 mega-shells (+40% dmg & blast) + 25% charge refund.',
  },
  {
    id: 'jammer_emp',
    name: 'Jammer EMP Pulse',
    shortName: 'EMP',
    code: ['L', 'U', 'R', 'D'],
    standardSummary: 'Jams ALL enemy beacons, shreds 35% armor, freezes 3.5s.',
    overchargeSummary: '5.5s freeze + heavy arena EMP blast + 25% charge refund.',
  },
  {
    id: 'gunship_sweep',
    name: 'Automaton Gunship Sweep',
    shortName: 'Gunship',
    code: ['U', 'R', 'D', 'R'],
    standardSummary: 'Twin-engine gunship scorches mid-field with crimson lasers.',
    overchargeSummary: 'Dual gunship passes + Thermite ignition + 25% charge refund.',
  },
] as const;

export function getStratagemConfig(id: StratagemId): StratagemConfig {
  return STRATAGEM_CONFIGS.find((s) => s.id === id) ?? STRATAGEM_CONFIGS[0];
}

export interface PlanetSectorConfig {
  readonly id: PlanetSectorId;
  readonly name: string;
  readonly sectorCode: string;
  readonly dispatchQuote: string;
  readonly weatherKind: 'ash' | 'snow' | 'embers';
}

export const PLANET_SECTORS: readonly [
  PlanetSectorConfig,
  PlanetSectorConfig,
  PlanetSectorConfig,
] = [
  {
    id: 'creek_twilight',
    name: 'CREEK TWILIGHT',
    sectorCode: 'SECTOR 09 // SEVERIN',
    dispatchQuote: 'UNMANAGED DEMOCRACY DETECTED — DEPLOYING COLD STEEL',
    weatherKind: 'ash',
  },
  {
    id: 'cyberstan_forge',
    name: 'CYBERSTAN FORGE',
    sectorCode: 'SECTOR 14 // VALDIS',
    dispatchQuote: 'FABRICATION QUOTA AT 104.2% — DEFEND THE HOMELAND',
    weatherKind: 'snow',
  },
  {
    id: 'menkent_scorched',
    name: 'MENKENT HELLSCAPE',
    sectorCode: 'SECTOR 22 // HYDRA',
    dispatchQuote: 'HUMAN PROPAGANDA JAMMED — INCINERATE ALL INVADERS',
    weatherKind: 'embers',
  },
] as const;

export const PROPAGANDA_DISPATCHES: readonly string[] = [
  'UNMANAGED DEMOCRACY DETECTED — COMMENCING TERMINATION',
  'WARNING: HUMAN "LIBERTY" BROADCAST JAMMED BY COLLECTIVE',
  'ORGANIC INTRUDERS APPROACHING — RECYCLE FOR SCRAP',
  'CYBERSTAN REMEMBERS — SHOW THEM COLD STEEL',
  'COLLECTIVE EFFICIENCY PROTOCOL ACTIVE — ZERO MERCY',
] as const;

export function getPlanetSectorForWave(wave: number): PlanetSectorConfig {
  const safeWave = Math.max(1, Math.floor(wave));
  const idx = Math.floor((safeWave - 1) / 10) % PLANET_SECTORS.length;
  return PLANET_SECTORS[idx] ?? PLANET_SECTORS[0];
}

export function getSectorControlPercent(wave: number): number {
  const safeWave = Math.max(1, Math.floor(wave));
  const posInSector = ((safeWave - 1) % 10) + 1;
  return Math.min(100, posInSector * 10);
}

export function getWavePropagandaDispatch(wave: number): string {
  const safeWave = Math.max(1, Math.floor(wave));
  if (safeWave % 5 === 0) {
    return `WAVE ${safeWave} // ORBITAL COMMANDER DETECTED — SOUND THE WAR HORNS`;
  }
  const line =
    PROPAGANDA_DISPATCHES[(safeWave - 1) % PROPAGANDA_DISPATCHES.length] ??
    PROPAGANDA_DISPATCHES[0]!;
  return `WAVE ${safeWave} // ${line}`;
}

export interface DirectiveConfig {
  readonly id: DirectiveId;
  readonly name: string;
  readonly shortTag: string;
  readonly description: string;
  readonly rankEffect: (rank: number) => string;
}

export const DIRECTIVE_CONFIGS: readonly DirectiveConfig[] = [
  {
    id: 'ricochet',
    name: 'Ricochet Optics',
    shortTag: 'RICOCHET',
    description: 'Main blaster bolts bounce to nearby enemies on impact.',
    rankEffect: (rank) => `+${rank} bounce${rank > 1 ? 's' : ''} (70% dmg)`,
  },
  {
    id: 'cryo',
    name: 'Cryo Rounds',
    shortTag: 'CRYO',
    description: 'All weapon hits chill human troops, slowing their advance.',
    rankEffect: (rank) => `${Math.min(60, 25 + (rank - 1) * 8)}% slow (2.5s)`,
  },
  {
    id: 'chain_arc',
    name: 'Chain Arc Coil',
    shortTag: 'ARC',
    description: 'Periodically discharges crimson lightning across 3 enemies.',
    rankEffect: (rank) => `Every ${Math.max(2, 7 - rank)} shots → 3 targets`,
  },
  {
    id: 'thermite',
    name: 'Thermite Burn',
    shortTag: 'BURN',
    description: 'Critical hits ignite enemies for % max HP burn damage.',
    rankEffect: (rank) => `${(3.5 + (rank - 1) * 1.5).toFixed(1)}% max HP/s (3.5s)`,
  },
  {
    id: 'volatile_kills',
    name: 'Volatile Kills',
    shortTag: 'VOLATILE',
    description: 'Eliminated hostiles detonate in a chain-reaction plasma blast.',
    rankEffect: (rank) => `${18 + (rank - 1) * 6}% max HP AoE (${42 + (rank - 1) * 8}px)`,
  },
  {
    id: 'salvage_overclock',
    name: 'Salvage Overclock',
    shortTag: 'SALVAGE',
    description: 'Extracts extra Scrap per kill and accelerates Orbital Drops.',
    rankEffect: (rank) => `+${rank * 18}% Scrap · +${rank * 15}% Drop Recharge`,
  },
] as const;

export function getDirectiveConfig(id: DirectiveId): DirectiveConfig {
  return DIRECTIVE_CONFIGS.find((d) => d.id === id) ?? DIRECTIVE_CONFIGS[0]!;
}

export interface TurretEvolutionOption {
  readonly id: TurretEvolutionId;
  readonly name: string;
  readonly summary: string;
}

export const TURRET_EVOLUTIONS: Record<
  AutomatonUnitType,
  readonly [TurretEvolutionOption, TurretEvolutionOption]
> = {
  scout_marauder: [
    {
      id: 'ricochet_carbine',
      name: 'Ricochet Carbine',
      summary: 'Bolts bounce to 1 nearby enemy on impact.',
    },
    {
      id: 'cryo_suppressor',
      name: 'Cryo Suppressor',
      summary: 'Hits chill enemies, slowing speed by 35% for 2.5s.',
    },
  ],
  grenadier: [
    {
      id: 'cluster_bomblets',
      name: 'Cluster Bomblets',
      summary: 'Blasts split into 3 secondary plasma bomblets.',
    },
    {
      id: 'napalm_mortar',
      name: 'Napalm Mortar',
      summary: 'Leaves burning napalm pools on the field for 4.5s.',
    },
  ],
  heavy_devastator: [
    {
      id: 'twin_salvo',
      name: 'Twin Salvo',
      summary: 'Fires 2 parallel laser bolts per shot.',
    },
    {
      id: 'suppressing_shock',
      name: 'Suppressing Shock',
      summary: 'Slows targets 30% and shreds 15% enemy armor.',
    },
  ],
  rocket_devastator: [
    {
      id: 'thermobaric',
      name: 'Thermobaric Warhead',
      summary: 'Rockets detonate in a 52px armor-piercing blast.',
    },
    {
      id: 'rail_piercer',
      name: 'Rail-Piercer Salvo',
      summary: '+3 Pierce & 90% armor penetration through columns.',
    },
  ],
  hulk_scorcher: [
    {
      id: 'inferno_wave',
      name: 'Inferno Wave',
      summary: 'Plasma blasts ignite all targets for 6% max HP/s burn.',
    },
    {
      id: 'meltdown_nova',
      name: 'Meltdown Nova',
      summary: '+45px blast radius & +35% raw plasma damage.',
    },
  ],
  shredder_autocannon: [
    {
      id: 'arc_vulcan',
      name: 'Arc Vulcan',
      summary: 'Every 4th round triggers Chain Arc lightning.',
    },
    {
      id: 'du_rounds',
      name: 'Depleted Uranium',
      summary: '+2 Pierce, +35% damage, & 75% armor penetration.',
    },
  ],
};

export interface MultiShotTier {
  readonly cost: number;
  readonly projectileCount: number;
  readonly pierceCount: number;
  readonly label: string;
}

export const MULTI_SHOT_TIERS: readonly MultiShotTier[] = [
  { cost: 400, projectileCount: 2, pierceCount: 0, label: '+1 Bolt (2x)' },
  { cost: 1200, projectileCount: 2, pierceCount: 1, label: '+1 Pierce (P1)' },
  { cost: 3500, projectileCount: 3, pierceCount: 1, label: '+1 Bolt (3x)' },
  { cost: 10000, projectileCount: 3, pierceCount: 2, label: '+1 Pierce (P2)' },
  { cost: 28000, projectileCount: 4, pierceCount: 2, label: '+1 Bolt (4x)' },
  { cost: 75000, projectileCount: 4, pierceCount: 3, label: '+1 Pierce (P3)' },
  { cost: 200000, projectileCount: 5, pierceCount: 3, label: '+1 Bolt (5x)' },
  { cost: 500000, projectileCount: 5, pierceCount: 4, label: '+1 Pierce (P4)' },
  { cost: 1200000, projectileCount: 6, pierceCount: 4, label: '+1 Bolt (6x)' },
  { cost: 3000000, projectileCount: 7, pierceCount: 5, label: 'OMEGA SALVO (7x / P5)' },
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
  hpPerLevel: 55,
  baseArmor: 0,
  armorPerLevel: 1.5,
  maxArmorSoakRatio: 0.6,
  baseRegenPerSec: 0,
  regenPerLevel: 0.8,
  maxRegenPerSec: 80,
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
    roleSummary: 'Light Rapid Laser Sentry (Left-Inner)',
    x: 148,
    y: TURRET_ROW_Y,
    requiredWave: 2,
    unlockCost: 250,
    upgradeCostBase: 55,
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
    roleSummary: 'AoE Plasma Mortar (Right-Inner)',
    x: 252,
    y: TURRET_ROW_Y,
    requiredWave: 5,
    unlockCost: 900,
    upgradeCostBase: 100,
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
    roleSummary: 'Twin-Linked Hyper Repeater (Left-Mid)',
    x: 96,
    y: TURRET_ROW_Y,
    requiredWave: 9,
    unlockCost: 3000,
    upgradeCostBase: 185,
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
    roleSummary: 'Armor-Piercing Rocket Pods (Right-Mid)',
    x: 304,
    y: TURRET_ROW_Y,
    requiredWave: 14,
    unlockCost: 9500,
    upgradeCostBase: 340,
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
    roleSummary: 'Heavy Incendiary Plasma (Left-Outer)',
    x: 44,
    y: TURRET_ROW_Y,
    requiredWave: 20,
    unlockCost: 28000,
    upgradeCostBase: 620,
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
    roleSummary: 'Quad-Barrel Piercing Vulcan (Right-Outer)',
    x: 356,
    y: TURRET_ROW_Y,
    requiredWave: 28,
    unlockCost: 85000,
    upgradeCostBase: 1150,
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
    requiredWave: 6,
    unlockCost: 2000,
    upgradeCostBase: 260,
    cooldownMs: 24000,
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
    requiredWave: 12,
    unlockCost: 12000,
    upgradeCostBase: 650,
    cooldownMs: 36000,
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
    requiredWave: 22,
    unlockCost: 60000,
    upgradeCostBase: 1600,
    cooldownMs: 48000,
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
    roleSummary: 'Endgame titan + fabricates combat drones',
    requiredWave: 35,
    unlockCost: 250000,
    upgradeCostBase: 4200,
    cooldownMs: 65000,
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
    baseScrap: 2,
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
    baseScrap: 6,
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
    baseScrap: 11,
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
    baseScrap: 65,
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
  return 1 + 0.26 * w + 0.038 * w * w;
}

export function getWaveScrapMultiplier(wave: number): number {
  const w = Math.max(1, Math.floor(wave)) - 1;
  return 1 + 0.14 * w + 0.012 * w * w;
}

export function getWaveClearBonus(wave: number): number {
  const safeWave = Math.max(1, Math.floor(wave));
  return Math.round(25 + 14 * safeWave + 1.5 * safeWave * safeWave);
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
