import {
  AIM_MAX_RAD,
  AIM_MIN_RAD,
  MAIN_TOWER_CONFIG,
  MULTI_SHOT_TIERS,
  SAVE_SCHEMA_VERSION,
  TURRET_ARCHETYPES,
  WALL_CONFIG,
} from './config';
import type {
  GameState,
  MainTowerState,
  MainTowerUpgradeStat,
  PersistedProgress,
  TurretSlotIndex,
  TurretSlotState,
  TurretUpgradeStat,
  WallState,
  WallUpgradeStat,
} from './types';

export function clampAimAngle(angleRad: number): number {
  let normalized = angleRad;
  while (normalized > Math.PI) normalized -= Math.PI * 2;
  while (normalized < -Math.PI) normalized += Math.PI * 2;

  // Angles in the lower hemisphere (positive radians) snap to the nearest upper-hemisphere bound
  if (normalized > 0) {
    return normalized > Math.PI / 2 ? AIM_MIN_RAD : AIM_MAX_RAD;
  }
  if (normalized < AIM_MIN_RAD) return AIM_MIN_RAD;
  if (normalized > AIM_MAX_RAD) return AIM_MAX_RAD;
  return normalized;
}

export function getMainTowerUpgradeCost(
  tower: MainTowerState,
  stat: MainTowerUpgradeStat,
): number | null {
  switch (stat) {
    case 'damage':
      return Math.floor(20 * Math.pow(1.35, tower.damageLevel - 1));
    case 'fireRate': {
      if (tower.cooldownMs <= MAIN_TOWER_CONFIG.minCooldownMs) return null;
      return Math.floor(30 * Math.pow(1.4, tower.fireRateLevel - 1));
    }
    case 'speed':
      return Math.floor(15 * Math.pow(1.25, tower.speedLevel - 1));
    case 'crit': {
      if (tower.critChance >= MAIN_TOWER_CONFIG.maxCritChance - 1e-6) return null;
      return Math.floor(40 * Math.pow(1.5, tower.critLevel - 1));
    }
    case 'multiShot': {
      const nextTier = MULTI_SHOT_TIERS[tower.multiShotLevel];
      return nextTier ? nextTier.cost : null;
    }
  }
}

export function computeMainTowerStats(levels: {
  damageLevel: number;
  fireRateLevel: number;
  speedLevel: number;
  critLevel: number;
  multiShotLevel: number;
}): Pick<
  MainTowerState,
  'damage' | 'cooldownMs' | 'projectileSpeed' | 'critChance' | 'projectileCount' | 'pierceCount'
> {
  const dmgLvl = Math.max(1, levels.damageLevel);
  const frLvl = Math.max(1, levels.fireRateLevel);
  const spdLvl = Math.max(1, levels.speedLevel);
  const critLvl = Math.max(1, levels.critLevel);
  const msLvl = Math.max(0, Math.min(MULTI_SHOT_TIERS.length, levels.multiShotLevel));

  const damage = MAIN_TOWER_CONFIG.baseDamage + (dmgLvl - 1) * MAIN_TOWER_CONFIG.damagePerLevel;
  const cooldownMs = Math.max(
    MAIN_TOWER_CONFIG.minCooldownMs,
    MAIN_TOWER_CONFIG.baseCooldownMs - (frLvl - 1) * MAIN_TOWER_CONFIG.cooldownReductionPerLevel,
  );
  const projectileSpeed =
    MAIN_TOWER_CONFIG.baseProjectileSpeed + (spdLvl - 1) * MAIN_TOWER_CONFIG.speedPerLevel;
  const critChance = Math.min(
    MAIN_TOWER_CONFIG.maxCritChance,
    MAIN_TOWER_CONFIG.baseCritChance + (critLvl - 1) * MAIN_TOWER_CONFIG.critPerLevel,
  );

  const activeTier = msLvl > 0 ? MULTI_SHOT_TIERS[msLvl - 1] : undefined;
  const projectileCount = activeTier ? activeTier.projectileCount : 1;
  const pierceCount = activeTier ? activeTier.pierceCount : 0;

  return {
    damage,
    cooldownMs,
    projectileSpeed,
    critChance,
    projectileCount,
    pierceCount,
  };
}

export function getTurretUnlockCost(slotIndex: TurretSlotIndex): number {
  return TURRET_ARCHETYPES[slotIndex].unlockCost;
}

export function getTurretUpgradeCost(
  slot: TurretSlotState,
  stat: TurretUpgradeStat,
): number | null {
  if (!slot.isUnlocked) return null;
  const archetype = TURRET_ARCHETYPES[slot.slotIndex];

  switch (stat) {
    case 'damage':
      return Math.floor(25 * Math.pow(1.32, slot.damageLevel - 1));
    case 'fireRate': {
      if (slot.cooldownMs <= archetype.minCooldownMs) return null;
      return Math.floor(35 * Math.pow(1.38, slot.fireRateLevel - 1));
    }
    case 'range': {
      if (slot.range >= archetype.maxRange) return null;
      return Math.floor(20 * Math.pow(1.28, slot.rangeLevel - 1));
    }
  }
}

export function computeTurretStats(
  slotIndex: TurretSlotIndex,
  levels: { damageLevel: number; fireRateLevel: number; rangeLevel: number },
): Pick<TurretSlotState, 'damage' | 'cooldownMs' | 'range' | 'splashRadius' | 'level'> {
  const archetype = TURRET_ARCHETYPES[slotIndex];
  const dmgLvl = Math.max(1, levels.damageLevel);
  const frLvl = Math.max(1, levels.fireRateLevel);
  const rngLvl = Math.max(1, levels.rangeLevel);

  const damage = archetype.baseDamage + (dmgLvl - 1) * archetype.damagePerLevel;
  const cooldownMs = Math.max(
    archetype.minCooldownMs,
    archetype.baseCooldownMs - (frLvl - 1) * archetype.cooldownReductionPerLevel,
  );
  const range = Math.min(
    archetype.maxRange,
    archetype.baseRange + (rngLvl - 1) * archetype.rangePerLevel,
  );
  const splashRadius =
    archetype.baseSplashRadius > 0
      ? archetype.baseSplashRadius + (dmgLvl - 1) * archetype.splashRadiusPerDamageLevel
      : 0;
  const level = dmgLvl + frLvl + rngLvl - 2;

  return { damage, cooldownMs, range, splashRadius, level };
}

export function getWallUpgradeCost(wall: WallState, stat: WallUpgradeStat): number | null {
  switch (stat) {
    case 'maxHp':
      return Math.floor(25 * Math.pow(1.3, wall.levelHp - 1));
    case 'armor':
      return Math.floor(45 * Math.pow(1.45, wall.levelArmor - 1));
    case 'regen': {
      if (wall.hpRegenPerSec >= WALL_CONFIG.maxRegenPerSec - 1e-6) return null;
      return Math.floor(50 * Math.pow(1.5, wall.levelRegen - 1));
    }
  }
}

export function computeWallStats(levels: {
  levelHp: number;
  levelArmor: number;
  levelRegen: number;
}): Pick<WallState, 'maxHp' | 'armor' | 'hpRegenPerSec'> {
  const hpLvl = Math.max(1, levels.levelHp);
  const armorLvl = Math.max(1, levels.levelArmor);
  const regenLvl = Math.max(1, levels.levelRegen);

  const maxHp = WALL_CONFIG.baseMaxHp + (hpLvl - 1) * WALL_CONFIG.hpPerLevel;
  const armor = WALL_CONFIG.baseArmor + (armorLvl - 1) * WALL_CONFIG.armorPerLevel;
  const hpRegenPerSec = Math.min(
    WALL_CONFIG.maxRegenPerSec,
    WALL_CONFIG.baseRegenPerSec + (regenLvl - 1) * WALL_CONFIG.regenPerLevel,
  );

  return { maxHp, armor, hpRegenPerSec };
}

export function computeWallDamageTaken(rawDamage: number, wallArmor: number): number {
  const maxSoak = Math.floor(rawDamage * WALL_CONFIG.maxArmorSoakRatio);
  const effectiveSoak = Math.min(wallArmor, maxSoak);
  return Math.max(1, Math.round(rawDamage - effectiveSoak));
}

export function getWaveProgressRatio(state: GameState): number {
  if (state.wave.totalEnemiesInWave <= 0) return 0;
  return Math.min(1, state.wave.enemiesKilledThisWave / state.wave.totalEnemiesInWave);
}

export function getNextMultiShotTierLabel(multiShotLevel: number): string | null {
  const tier = MULTI_SHOT_TIERS[multiShotLevel];
  return tier ? tier.label : null;
}

export function extractPersistedProgress(
  state: GameState,
  soundMuted: boolean,
  savedAtMs: number,
): PersistedProgress {
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    scrap: state.scrap,
    currentWave: state.wave.currentWave,
    highestWave: state.wave.highestWave,
    mainTowerUpgrades: {
      damageLevel: state.mainTower.damageLevel,
      fireRateLevel: state.mainTower.fireRateLevel,
      speedLevel: state.mainTower.speedLevel,
      critLevel: state.mainTower.critLevel,
      multiShotLevel: state.mainTower.multiShotLevel,
    },
    turretSlots: state.turretSlots.map((slot) => ({
      slotIndex: slot.slotIndex,
      isUnlocked: slot.isUnlocked,
      level: slot.level,
      damageLevel: slot.damageLevel,
      fireRateLevel: slot.fireRateLevel,
      rangeLevel: slot.rangeLevel,
      targetingPriority: slot.targetingPriority,
    })),
    wallUpgrades: {
      levelHp: state.wall.levelHp,
      levelArmor: state.wall.levelArmor,
      levelRegen: state.wall.levelRegen,
    },
    settings: {
      alwaysAutoFire: state.aim.alwaysAutoFire,
      soundMuted,
    },
    lifetimeStats: { ...state.stats },
    lastSavedAt: savedAtMs,
  };
}
