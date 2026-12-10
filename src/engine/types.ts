export type GamePhase = 'idle' | 'playing' | 'paused' | 'wave_clear' | 'defeat';

export type EnemyType =
  | 'drop_trooper'
  | 'shield_breacher'
  | 'exo_walker'
  | 'orbital_commander';

export type AutomatonUnitType =
  | 'scout_marauder'
  | 'grenadier'
  | 'heavy_devastator'
  | 'rocket_devastator'
  | 'hulk_scorcher'
  | 'shredder_autocannon';

export type DropUnitType =
  | 'berserker_pod'
  | 'hulk_juggernaut'
  | 'annihilator_tank'
  | 'factory_strider';

export type TurretSlotIndex = 0 | 1 | 2 | 3 | 4 | 5;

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
  readonly armor: number; // 0.0 to 1.0
  readonly attackIntervalMs: number;
  attackCooldownMs: number;
}

export interface ProjectileEntity {
  readonly id: string;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  readonly radius: number;
  damage: number;
  readonly isCritical: boolean;
  pierceRemaining: number;
  hitEnemyIds: string[];
  splashRadius?: number;
  armorPenetration?: number;
  readonly source: 'main_tower' | 'turret' | 'drop_unit';
  readonly sourceSlotIndex?: TurretSlotIndex;
  readonly sourceUnitType?: AutomatonUnitType;
  readonly sourceDropType?: DropUnitType | 'strider_drone';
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

export interface DropSlotState {
  readonly dropType: DropUnitType;
  readonly isUnlocked: boolean;
  readonly level: number; // 1..100 permanent upgrade level
  cooldownMs: number;
  currentCooldownMs: number;
}

export interface DeployedUnitEntity {
  readonly id: string;
  readonly unitType: DropUnitType | 'strider_drone';
  x: number;
  y: number;
  readonly radius: number;
  hp: number;
  readonly maxHp: number;
  readonly armor: number;
  readonly damage: number;
  readonly range: number;
  readonly cooldownMs: number;
  currentCooldownMs: number;
  readonly splashRadius: number;
  readonly armorPenetration: number;
  readonly projectileSpeed: number;
  angleRad: number;
  targetId: string | null;
  spawnTimerMs: number; // Used by Factory Strider to fabricate mini drones
  lifetimeRemainingMs: number;
  readonly maxLifetimeMs: number;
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
  critMultiplier: number;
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
  totalDropsDeployed: number;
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
  turretSlots: [
    TurretSlotState,
    TurretSlotState,
    TurretSlotState,
    TurretSlotState,
    TurretSlotState,
    TurretSlotState,
  ];
  dropSlots: [DropSlotState, DropSlotState, DropSlotState, DropSlotState];
  deployedUnits: DeployedUnitEntity[];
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
  | {
      type: 'UPGRADE_MAIN_TOWER';
      payload: { stat: MainTowerUpgradeStat; count?: number };
    }
  | { type: 'UNLOCK_TURRET'; payload: { slotIndex: TurretSlotIndex } }
  | {
      type: 'UPGRADE_TURRET';
      payload: { slotIndex: TurretSlotIndex; stat: TurretUpgradeStat; count?: number };
    }
  | {
      type: 'SET_TURRET_PRIORITY';
      payload: { slotIndex: TurretSlotIndex; priority: TurretPriority };
    }
  | { type: 'UPGRADE_WALL'; payload: { stat: WallUpgradeStat; count?: number } }
  | { type: 'UNLOCK_DROP'; payload: { dropType: DropUnitType } }
  | { type: 'UPGRADE_DROP'; payload: { dropType: DropUnitType; count?: number } }
  | { type: 'DEPLOY_DROP'; payload: { dropType: DropUnitType; x?: number; y?: number } }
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
      dropType?: DropUnitType | 'strider_drone';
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
      unitType: AutomatonUnitType | DropUnitType;
    }
  | {
      type: 'DROP_LANDED';
      dropType: DropUnitType;
      x: number;
      y: number;
      impactRadius: number;
    }
  | {
      type: 'DEPLOYED_UNIT_DESTROYED';
      unitType: DropUnitType | 'strider_drone';
      x: number;
      y: number;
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
  slotIndex: number;
  unitType?: AutomatonUnitType;
  isUnlocked: boolean;
  level: number;
  damageLevel?: number;
  fireRateLevel?: number;
  rangeLevel?: number;
  targetingPriority: TurretPriority;
}

export interface PersistedDropSlot {
  dropType: DropUnitType;
  isUnlocked: boolean;
  level: number;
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
  dropSlots: PersistedDropSlot[];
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
