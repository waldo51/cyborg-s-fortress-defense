import {
  AIM_MAX_RAD,
  AIM_MIN_RAD,
  DETECTOR_HALF_CONE_RAD,
  DIRECTIVE_CONFIGS,
  DIRECTIVE_WAVE_INTERVAL,
  getDropConfig,
  getStratagemConfig,
  MAIN_TOWER_CONFIG,
  MAIN_TOWER_MUZZLE_Y,
  MAIN_TOWER_X,
  MAX_DIRECTIVE_RANK,
  MAX_UPGRADE_LEVEL,
  MULTI_SHOT_TIERS,
  SAVE_SCHEMA_VERSION,
  STRATAGEM_MAX_CHARGE,
  TURRET_ARCHETYPES,
  TURRET_EVOLUTION_REQUIRED_LEVEL,
  WALL_CONFIG,
} from './config';
import type {
  DirectiveId,
  DropSlotState,
  DropUnitType,
  GameState,
  MainTowerState,
  MainTowerUpgradeStat,
  PersistedProgress,
  StratagemArrow,
  StratagemId,
  TurretEvolutionId,
  TurretSlotIndex,
  TurretSlotState,
  TurretUpgradeStat,
  WallState,
  WallUpgradeStat,
} from './types';

export function createEmptyDirectives(): Record<DirectiveId, number> {
  return {
    ricochet: 0,
    cryo: 0,
    chain_arc: 0,
    thermite: 0,
    volatile_kills: 0,
    salvage_overclock: 0,
  };
}

export function getUnclaimedDirectiveCount(
  highestWave: number,
  directivesClaimedCount: number,
): number {
  const earned = Math.floor(Math.max(0, highestWave) / DIRECTIVE_WAVE_INTERVAL);
  return Math.max(0, earned - directivesClaimedCount);
}

export function getAvailableDirectiveChoices(
  directives: Record<DirectiveId, number>,
  seedIndex: number,
): DirectiveId[] | null {
  const eligible = DIRECTIVE_CONFIGS.map((c) => c.id).filter(
    (id) => (directives[id] ?? 0) < MAX_DIRECTIVE_RANK,
  );
  if (eligible.length === 0) return null;
  if (eligible.length <= 3) return eligible;

  // Deterministic Fisher-Yates shuffle based on claim index
  const pool = [...eligible];
  let s = ((seedIndex + 1) * 2654435761) >>> 0;
  for (let i = pool.length - 1; i > 0; i--) {
    s = (1664525 * s + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = pool[i]!;
    pool[i] = pool[j]!;
    pool[j] = tmp;
  }
  return pool.slice(0, 3);
}

export function canEvolveTurret(slot: TurretSlotState): boolean {
  return (
    slot.isUnlocked &&
    slot.evolution === null &&
    slot.level >= TURRET_EVOLUTION_REQUIRED_LEVEL
  );
}

export function isPointInDetectorBeam(
  x: number,
  y: number,
  detectorAngleRad: number,
): boolean {
  const dx = x - MAIN_TOWER_X;
  const dy = y - MAIN_TOWER_MUZZLE_Y;
  if (dy >= 0) return false;
  const angle = Math.atan2(dy, dx);
  let delta = angle - detectorAngleRad;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return Math.abs(delta) <= DETECTOR_HALF_CONE_RAD;
}

export function getMissionEfficiencyRating(wallHpRatio: number): {
  grade: string;
  label: string;
} {
  if (wallHpRatio >= 0.9) return { grade: 'S', label: 'OPTIMAL COLLECTIVE EFFICIENCY' };
  if (wallHpRatio >= 0.65) return { grade: 'A', label: 'EXEMPLARY DEFENSE' };
  if (wallHpRatio >= 0.35) return { grade: 'B', label: 'ACCEPTABLE INTEGRITY' };
  return { grade: 'C', label: 'CRITICAL STRUCTURAL WEAR' };
}

export function isStratagemReady(state: GameState): boolean {
  return state.stratagemCharge >= STRATAGEM_MAX_CHARGE;
}

export function evaluateStratagemCode(
  stratagemId: StratagemId,
  entered: readonly StratagemArrow[],
): 'incomplete' | 'matched' | 'mismatch' {
  const expected = getStratagemConfig(stratagemId).code;
  for (let i = 0; i < entered.length; i++) {
    if (entered[i] !== expected[i]) return 'mismatch';
  }
  return entered.length === expected.length ? 'matched' : 'incomplete';
}

export function clampAimAngle(angleRad: number): number {
  let normalized = angleRad;
  while (normalized > Math.PI) normalized -= Math.PI * 2;
  while (normalized < -Math.PI) normalized += Math.PI * 2;

  if (normalized > 0) {
    return normalized > Math.PI / 2 ? AIM_MIN_RAD : AIM_MAX_RAD;
  }
  if (normalized < AIM_MIN_RAD) return AIM_MIN_RAD;
  if (normalized > AIM_MAX_RAD) return AIM_MAX_RAD;
  return normalized;
}

export function getUnlockedWaveWatermark(state: GameState): number {
  return Math.max(state.wave.currentWave, state.wave.highestWave);
}

export function isTurretWaveUnlocked(
  state: GameState,
  slotIndex: TurretSlotIndex,
): boolean {
  return getUnlockedWaveWatermark(state) >= TURRET_ARCHETYPES[slotIndex].requiredWave;
}

export function isDropWaveUnlocked(state: GameState, dropType: DropUnitType): boolean {
  return getUnlockedWaveWatermark(state) >= getDropConfig(dropType).requiredWave;
}

export function getMainTowerSingleCost(
  stat: MainTowerUpgradeStat,
  currentLevel: number,
): number | null {
  if (stat === 'multiShot') {
    const nextTier = MULTI_SHOT_TIERS[currentLevel];
    return nextTier ? nextTier.cost : null;
  }
  if (currentLevel >= MAX_UPGRADE_LEVEL) return null;

  switch (stat) {
    case 'damage':
      return Math.floor(45 * Math.pow(1.155, currentLevel - 1));
    case 'fireRate':
      return Math.floor(60 * Math.pow(1.16, currentLevel - 1));
    case 'speed':
      return Math.floor(40 * Math.pow(1.145, currentLevel - 1));
    case 'crit':
      return Math.floor(75 * Math.pow(1.165, currentLevel - 1));
  }
}

export function getMainTowerUpgradeCost(
  tower: MainTowerState,
  stat: MainTowerUpgradeStat,
): number | null {
  const currentLevel =
    stat === 'damage'
      ? tower.damageLevel
      : stat === 'fireRate'
        ? tower.fireRateLevel
        : stat === 'speed'
          ? tower.speedLevel
          : stat === 'crit'
            ? tower.critLevel
            : tower.multiShotLevel;
  return getMainTowerSingleCost(stat, currentLevel);
}

export function computeMainTowerStats(levels: {
  damageLevel: number;
  fireRateLevel: number;
  speedLevel: number;
  critLevel: number;
  multiShotLevel: number;
}): Pick<
  MainTowerState,
  | 'damage'
  | 'cooldownMs'
  | 'projectileSpeed'
  | 'critChance'
  | 'critMultiplier'
  | 'projectileCount'
  | 'pierceCount'
> {
  const dmgLvl = Math.max(1, Math.min(MAX_UPGRADE_LEVEL, levels.damageLevel));
  const frLvl = Math.max(1, Math.min(MAX_UPGRADE_LEVEL, levels.fireRateLevel));
  const spdLvl = Math.max(1, Math.min(MAX_UPGRADE_LEVEL, levels.speedLevel));
  const critLvl = Math.max(1, Math.min(MAX_UPGRADE_LEVEL, levels.critLevel));
  const msLvl = Math.max(0, Math.min(MULTI_SHOT_TIERS.length, levels.multiShotLevel));

  const damage =
    MAIN_TOWER_CONFIG.baseDamage +
    (dmgLvl - 1) * MAIN_TOWER_CONFIG.damagePerLevel +
    Math.floor(Math.pow(dmgLvl - 1, 1.45));

  const frProgress = (frLvl - 1) / (MAX_UPGRADE_LEVEL - 1);
  const cooldownMs = Math.max(
    MAIN_TOWER_CONFIG.minCooldownMs,
    Math.round(
      MAIN_TOWER_CONFIG.minCooldownMs +
        (MAIN_TOWER_CONFIG.baseCooldownMs - MAIN_TOWER_CONFIG.minCooldownMs) *
          Math.pow(1 - frProgress, 2.6),
    ),
  );

  const projectileSpeed =
    MAIN_TOWER_CONFIG.baseProjectileSpeed + (spdLvl - 1) * MAIN_TOWER_CONFIG.speedPerLevel;

  const critChance = Math.min(
    MAIN_TOWER_CONFIG.maxCritChance,
    MAIN_TOWER_CONFIG.baseCritChance + (critLvl - 1) * MAIN_TOWER_CONFIG.critPerLevel,
  );
  const critMultiplier =
    MAIN_TOWER_CONFIG.baseCritMultiplier +
    Math.floor((critLvl - 1) / 10) * MAIN_TOWER_CONFIG.critMultPer10Levels;

  const activeTier = msLvl > 0 ? MULTI_SHOT_TIERS[msLvl - 1] : undefined;
  const projectileCount = activeTier ? activeTier.projectileCount : 1;
  const pierceCount = activeTier ? activeTier.pierceCount : 0;

  return {
    damage,
    cooldownMs,
    projectileSpeed,
    critChance,
    critMultiplier,
    projectileCount,
    pierceCount,
  };
}

export function getTurretUnlockCost(slotIndex: TurretSlotIndex): number {
  return TURRET_ARCHETYPES[slotIndex].unlockCost;
}

export function getTurretSingleCost(
  slotIndex: TurretSlotIndex,
  stat: TurretUpgradeStat,
  currentLevel: number,
): number | null {
  if (currentLevel >= MAX_UPGRADE_LEVEL) return null;
  const base = TURRET_ARCHETYPES[slotIndex].upgradeCostBase;
  switch (stat) {
    case 'damage':
      return Math.floor(base * Math.pow(1.155, currentLevel - 1));
    case 'fireRate':
      return Math.floor(base * 1.25 * Math.pow(1.16, currentLevel - 1));
    case 'range':
      return Math.floor(base * 0.85 * Math.pow(1.145, currentLevel - 1));
  }
}

export function getTurretUpgradeCost(
  slot: TurretSlotState,
  stat: TurretUpgradeStat,
): number | null {
  if (!slot.isUnlocked) return null;
  const currentLevel =
    stat === 'damage'
      ? slot.damageLevel
      : stat === 'fireRate'
        ? slot.fireRateLevel
        : slot.rangeLevel;
  return getTurretSingleCost(slot.slotIndex, stat, currentLevel);
}

export function computeTurretStats(
  slotIndex: TurretSlotIndex,
  levels: { damageLevel: number; fireRateLevel: number; rangeLevel: number },
  evolution: TurretEvolutionId | null = null,
): Pick<TurretSlotState, 'damage' | 'cooldownMs' | 'range' | 'splashRadius' | 'level'> {
  const archetype = TURRET_ARCHETYPES[slotIndex];
  const dmgLvl = Math.max(1, Math.min(MAX_UPGRADE_LEVEL, levels.damageLevel));
  const frLvl = Math.max(1, Math.min(MAX_UPGRADE_LEVEL, levels.fireRateLevel));
  const rngLvl = Math.max(1, Math.min(MAX_UPGRADE_LEVEL, levels.rangeLevel));

  const rawDamage =
    archetype.baseDamage +
    (dmgLvl - 1) * archetype.damagePerLevel +
    Math.pow(dmgLvl - 1, 1.38);
  const dmgMultiplier =
    evolution === 'meltdown_nova' || evolution === 'du_rounds' ? 1.35 : 1;
  const damage = Math.round(rawDamage * dmgMultiplier);

  const frProgress = (frLvl - 1) / (MAX_UPGRADE_LEVEL - 1);
  const cooldownMs = Math.max(
    archetype.minCooldownMs,
    Math.round(
      archetype.minCooldownMs +
        (archetype.baseCooldownMs - archetype.minCooldownMs) *
          Math.pow(1 - frProgress, 2.5),
    ),
  );
  const range = Math.min(
    archetype.maxRange,
    Math.round(archetype.baseRange + (rngLvl - 1) * archetype.rangePerLevel),
  );
  let splashRadius =
    archetype.baseSplashRadius > 0
      ? Math.round(
          archetype.baseSplashRadius +
            (dmgLvl - 1) * archetype.splashRadiusPerDamageLevel,
        )
      : 0;
  if (evolution === 'thermobaric') {
    splashRadius = Math.max(splashRadius, 52);
  } else if (evolution === 'meltdown_nova') {
    splashRadius += 45;
  }

  const level = dmgLvl + frLvl + rngLvl - 2;

  return { damage, cooldownMs, range, splashRadius, level };
}

export function getDropUnlockCost(dropType: DropUnitType): number {
  return getDropConfig(dropType).unlockCost;
}

export function getDropUpgradeCost(slot: DropSlotState): number | null {
  if (!slot.isUnlocked || slot.level >= MAX_UPGRADE_LEVEL) return null;
  const cfg = getDropConfig(slot.dropType);
  return Math.floor(cfg.upgradeCostBase * Math.pow(1.165, slot.level - 1));
}

export function computeDropUnitCombatStats(dropType: DropUnitType, level: number) {
  const cfg = getDropConfig(dropType);
  const lvl = Math.max(1, Math.min(MAX_UPGRADE_LEVEL, level));
  const progress = (lvl - 1) / (MAX_UPGRADE_LEVEL - 1);
  const maxHp = Math.round(
    cfg.baseHp + (lvl - 1) * cfg.hpPerLevel + Math.pow(lvl - 1, 1.55) * 6,
  );
  const damage = Math.round(
    cfg.baseDamage + (lvl - 1) * cfg.damagePerLevel + Math.pow(lvl - 1, 1.45) * 2,
  );
  const attackCooldownMs = Math.max(
    cfg.minCooldownMs,
    Math.round(
      cfg.minCooldownMs +
        (cfg.baseCooldownMs - cfg.minCooldownMs) * Math.pow(1 - progress, 2.4),
    ),
  );
  const impactDamage = Math.round(
    cfg.impactDamage * (1 + (lvl - 1) * 0.22 + Math.pow(lvl - 1, 1.3) * 0.04),
  );
  const deployCooldownMs = Math.max(
    Math.round(cfg.cooldownMs * 0.45),
    Math.round(cfg.cooldownMs * Math.pow(0.992, lvl - 1)),
  );
  return { maxHp, damage, attackCooldownMs, impactDamage, deployCooldownMs };
}

export function getWallSingleCost(
  stat: WallUpgradeStat,
  currentLevel: number,
): number | null {
  if (currentLevel >= MAX_UPGRADE_LEVEL) return null;
  switch (stat) {
    case 'maxHp':
      return Math.floor(120 * Math.pow(1.24, currentLevel - 1));
    case 'armor':
      return Math.floor(220 * Math.pow(1.28, currentLevel - 1));
    case 'regen':
      return Math.floor(260 * Math.pow(1.28, currentLevel - 1));
  }
}

export function getWallUpgradeCost(wall: WallState, stat: WallUpgradeStat): number | null {
  const currentLevel =
    stat === 'maxHp'
      ? wall.levelHp
      : stat === 'armor'
        ? wall.levelArmor
        : wall.levelRegen;
  return getWallSingleCost(stat, currentLevel);
}

export function computeWallStats(levels: {
  levelHp: number;
  levelArmor: number;
  levelRegen: number;
}): Pick<WallState, 'maxHp' | 'armor' | 'hpRegenPerSec'> {
  const hpLvl = Math.max(1, Math.min(MAX_UPGRADE_LEVEL, levels.levelHp));
  const armorLvl = Math.max(1, Math.min(MAX_UPGRADE_LEVEL, levels.levelArmor));
  const regenLvl = Math.max(1, Math.min(MAX_UPGRADE_LEVEL, levels.levelRegen));

  const maxHp =
    WALL_CONFIG.baseMaxHp +
    (hpLvl - 1) * WALL_CONFIG.hpPerLevel +
    Math.floor(Math.pow(hpLvl - 1, 1.35) * 3);
  const armor = Math.floor(
    WALL_CONFIG.baseArmor + (armorLvl - 1) * WALL_CONFIG.armorPerLevel,
  );
  const hpRegenPerSec = Math.min(
    WALL_CONFIG.maxRegenPerSec,
    Number(((regenLvl - 1) * WALL_CONFIG.regenPerLevel).toFixed(1)),
  );

  return { maxHp, armor, hpRegenPerSec };
}

export function computeWallDamageTaken(rawDamage: number, wallArmor: number): number {
  const maxSoak = Math.floor(rawDamage * WALL_CONFIG.maxArmorSoakRatio);
  const effectiveSoak = Math.min(wallArmor, maxSoak);
  return Math.max(1, Math.round(rawDamage - effectiveSoak));
}

export function previewBulkCost(
  currentLevel: number,
  maxLevel: number,
  requestedCount: number,
  costAtLevel: (lvl: number) => number | null,
): { totalCost: number; levelsBought: number } | null {
  const first = costAtLevel(currentLevel);
  if (first === null) return null;
  let totalCost = 0;
  let levelsBought = 0;
  const steps = Math.max(1, Math.floor(requestedCount));
  for (let i = 0; i < steps; i++) {
    if (currentLevel + i >= maxLevel) break;
    const c = costAtLevel(currentLevel + i);
    if (c === null) break;
    totalCost += c;
    levelsBought += 1;
  }
  return levelsBought > 0 ? { totalCost, levelsBought } : null;
}

export function getWaveProgressRatio(state: GameState): number {
  if (state.wave.totalEnemiesInWave <= 0) return 0;
  return Math.min(1, state.wave.enemiesKilledThisWave / state.wave.totalEnemiesInWave);
}

export function getNextMultiShotTierLabel(multiShotLevel: number): string | null {
  const tier = MULTI_SHOT_TIERS[multiShotLevel];
  return tier ? tier.label : null;
}

export function formatCompactNumber(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 10_000) return `${(value / 1_000).toFixed(1)}K`;
  return Math.floor(value).toLocaleString();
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
      unitType: slot.unitType,
      isUnlocked: slot.isUnlocked,
      level: slot.level,
      damageLevel: slot.damageLevel,
      fireRateLevel: slot.fireRateLevel,
      rangeLevel: slot.rangeLevel,
      targetingPriority: slot.targetingPriority,
      evolution: slot.evolution,
    })),
    dropSlots: state.dropSlots.map((drop) => ({
      dropType: drop.dropType,
      isUnlocked: drop.isUnlocked,
      level: drop.level,
    })),
    directives: { ...state.directives },
    directivesClaimedCount: state.directivesClaimedCount,
    wallUpgrades: {
      levelHp: state.wall.levelHp,
      levelArmor: state.wall.levelArmor,
      levelRegen: state.wall.levelRegen,
    },
    settings: {
      alwaysAutoFire: state.aim.alwaysAutoFire,
      soundMuted,
      autoDeployDrops: state.autoDeployDrops,
    },
    lifetimeStats: { ...state.stats },
    lastSavedAt: savedAtMs,
  };
}
