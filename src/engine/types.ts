export type GamePhase = 'idle' | 'playing' | 'paused' | 'wave_clear' | 'defeat';

export type EnemyType =
  | 'drop_trooper'
  | 'shield_breacher'
  | 'exo_walker'
  | 'orbital_commander';

export type AutomatonUnitType =
  | 'grenadier'
  | 'heavy_devastator'
  | 'rocket_devastator'
  | 'hulk_scorcher';

export type TurretSlotIndex = 0 | 1 | 2 | 3;

export type TurretPriority = 'nearest_to_wall' | 'lowest_hp' | 'highest_hp';

export type MainTowerUpgradeStat =
  | 'damage'
  | 'fireRate'
  | 'speed'
  | 'crit'
  | 'multiShot';

export type TurretUpgradeStat = 'damage' | 'fireRate' | 'range';

export type WallUpgradeStat = 'maxHp' | 'armor' | 'regen';

export interface Vector2D {
  x: number;
  y: number;
}

export interface EnemyEntity {
  readonly id: string;
  readonly type: EnemyType;
  x: number;
  y: number;
  readonly radius: number;
  hp: number;
  readonly maxHp: number;
  readonly speed: number;
  readonly damage: number;
  readonly scrapValue: number;
  readonly armor: number; // 0.0 to 1.0 (fraction of damage blocked)
  readonly attackIntervalMs: number;
  attackCooldownMs: number;
}

export interface ProjectileEntity {
  readonly id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  readonly radius: number;
  damage: number;
  readonly isCritical: boolean;
  pierceRemaining: number;
  hitEnemyIds: string[];
  splashRadius?: number;
  armorPenetration?: number; // 0.0 to 1.0 fraction of target armor ignored
  readonly source: 'main_tower' | 'turret';
  readonly sourceSlotIndex?: TurretSlotIndex;
  readonly sourceUnitType?: AutomatonUnitType;
}

export interface TurretSlotState {
  readonly slotIndex: TurretSlotIndex;
  readonly unitType: AutomatonUnitType;
  readonly isUnlocked: boolean;
  readonly level: number;
  readonly damageLevel: number;
  readonly fireRateLevel: number;
  readonly rangeLevel: number;
  readonly x: number;
  readonly y: number;
  range: number;
  damage: number;
  cooldownMs: number;
  currentCooldownMs: number;
  angleRad: number;
  targetId: string | null;
  targetingPriority: TurretPriority;
  splashRadius: number;
}

export interface MainTowerState {
  damageLevel: number;
  fireRateLevel: number;
  speedLevel: number;
  critLevel: number;
  multiShotLevel: number;
  damage: number;
  cooldownMs: number;
  currentCooldownMs: number;
  projectileSpeed: number;
  critChance: number;
  projectileCount: number;
  pierceCount: number;
}

export interface WallState {
  hp: number;
  maxHp: number;
  armor: number;
  hpRegenPerSec: number;
  levelHp: number;
  levelArmor: number;
  levelRegen: number;
}

export interface WaveQueueItem {
  enemyType: EnemyType;
  spawnDelayMs: number;
}

export interface WaveState {
  currentWave: number;
  highestWave: number;
  totalEnemiesInWave: number;
  enemiesSpawnedCount: number;
  enemiesKilledThisWave: number;
  scrapEarnedThisWave: number;
  lastWaveClearBonus: number;
  lastConsolationScrap: number;
  spawnQueue: WaveQueueItem[];
  nextSpawnDelayMs: number;
}

export interface GameStats {
  lifetimeKills: number;
  lifetimeScrapEarned: number;
  totalShotsFired: number;
  totalDamageDealt: number;
}

export interface GameState {
  readonly arenaWidth: number;
  readonly arenaHeight: number;
  phase: GamePhase;
  scrap: number;
  speedMultiplier: 1 | 2;
  nextEntityId: number;
  aim: {
    isAiming: boolean;
    aimAngleRad: number;
    alwaysAutoFire: boolean;
  };
  wall: WallState;
  mainTower: MainTowerState;
  turretSlots: [TurretSlotState, TurretSlotState, TurretSlotState, TurretSlotState];
  enemies: EnemyEntity[];
  projectiles: ProjectileEntity[];
  wave: WaveState;
  stats: GameStats;
}

export type GameAction =
  | { type: 'AIM_START'; payload: { angleRad: number } }
  | { type: 'AIM_MOVE'; payload: { angleRad: number } }
  | { type: 'AIM_END' }
  | { type: 'TOGGLE_AUTO_FIRE' }
  | { type: 'START_WAVE' }
  | { type: 'ADVANCE_WAVE' }
  | { type: 'RETRY_WAVE' }
  | { type: 'TOGGLE_SPEED' }
  | { type: 'SET_PAUSED'; payload: { paused: boolean } }
  | { type: 'UPGRADE_MAIN_TOWER'; payload: { stat: MainTowerUpgradeStat } }
  | { type: 'UNLOCK_TURRET'; payload: { slotIndex: TurretSlotIndex } }
  | {
      type: 'UPGRADE_TURRET';
      payload: { slotIndex: TurretSlotIndex; stat: TurretUpgradeStat };
    }
  | {
      type: 'SET_TURRET_PRIORITY';
      payload: { slotIndex: TurretSlotIndex; priority: TurretPriority };
    }
  | { type: 'UPGRADE_WALL'; payload: { stat: WallUpgradeStat } }
  | { type: 'HYDRATE_SAVE'; payload: { progress: PersistedProgress } }
  | { type: 'RESET_SAVE' };

export type GameEvent =
  | {
      type: 'PROJECTILE_FIRED';
      x: number;
      y: number;
      angleRad: number;
      isMainTower: boolean;
      unitType?: AutomatonUnitType;
    }
  | {
      type: 'ENEMY_HIT';
      enemyId: string;
      x: number;
      y: number;
      damage: number;
      isCrit: boolean;
      isSplash?: boolean;
    }
  | {
      type: 'SPLASH_DETONATED';
      x: number;
      y: number;
      radius: number;
      unitType: AutomatonUnitType;
    }
  | {
      type: 'ENEMY_KILLED';
      enemyId: string;
      enemyType: EnemyType;
      x: number;
      y: number;
      scrap: number;
    }
  | { type: 'WALL_DAMAGED'; currentHp: number; damageTaken: number }
  | { type: 'WAVE_CLEARED'; wave: number; bonusScrap: number }
  | { type: 'WAVE_FAILED'; wave: number; consolationScrap: number }
  | { type: 'UPGRADE_PURCHASED'; category: string; cost: number };

export interface PersistedTurretSlot {
  slotIndex: TurretSlotIndex;
  isUnlocked: boolean;
  level: number;
  damageLevel?: number;
  fireRateLevel?: number;
  rangeLevel?: number;
  targetingPriority: TurretPriority;
}

export interface PersistedProgress {
  schemaVersion: number;
  scrap: number;
  currentWave: number;
  highestWave: number;
  mainTowerUpgrades: {
    damageLevel: number;
    fireRateLevel: number;
    speedLevel: number;
    critLevel: number;
    multiShotLevel: number;
  };
  turretSlots: PersistedTurretSlot[];
  wallUpgrades: {
    levelHp: number;
    levelArmor: number;
    levelRegen: number;
  };
  settings: {
    alwaysAutoFire: boolean;
    soundMuted: boolean;
  };
  lifetimeStats: GameStats;
  lastSavedAt: number;
}
