export type GamePhase = 'idle' | 'playing' | 'paused' | 'wave_clear' | 'defeat';

export type SpeedMultiplier = 1 | 2 | 3 | 5;

export type PlanetSectorId =
  | 'creek_twilight'
  | 'cyberstan_forge'
  | 'menkent_scorched';

export type EnemyBeaconType = 'hellpod_reinforcement' | 'eagle_airstrike';

export type StratagemId = 'orbital_barrage' | 'jammer_emp' | 'gunship_sweep';

export type StratagemArrow = 'U' | 'D' | 'L' | 'R';

export interface PendingBarrageShell {
  readonly x: number;
  readonly y: number;
  delayMs: number;
  readonly radius: number;
  readonly damage: number;
  readonly overcharged: boolean;
}

export interface PendingGunshipPass {
  readonly y: number;
  delayMs: number;
  readonly damage: number;
  readonly overcharged: boolean;
}

export interface EnemyBeaconEntity {
  readonly id: string;
  readonly beaconType: EnemyBeaconType;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  hp: number;
  readonly maxHp: number;
  countdownMs: number;
  readonly maxCountdownMs: number;
  readonly scrapBounty: number;
}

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

export type DirectiveId =
  | 'ricochet'
  | 'cryo'
  | 'chain_arc'
  | 'thermite'
  | 'volatile_kills'
  | 'salvage_overclock';

export type TurretEvolutionId =
  | 'ricochet_carbine'
  | 'cryo_suppressor'
  | 'cluster_bomblets'
  | 'napalm_mortar'
  | 'twin_salvo'
  | 'suppressing_shock'
  | 'thermobaric'
  | 'rail_piercer'
  | 'inferno_wave'
  | 'meltdown_nova'
  | 'arc_vulcan'
  | 'du_rounds';

export interface HazardZoneEntity {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly dps: number;
  remainingMs: number;
  readonly maxDurationMs: number;
  tickAccumulatorMs: number;
}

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
  slowFactor: number; // 0.0 to 0.7 (fraction speed reduced by Cryo)
  slowRemainingMs: number;
  burnDps: number; // Damage per second from Thermite / Napalm
  burnRemainingMs: number;
  armorShred: number; // 0.0 to 0.35 extra armor stripped by Suppressing Shock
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
  bouncesRemaining: number;
  hitEnemyIds: string[];
  splashRadius?: number;
  armorPenetration?: number;
  applySlowFactor?: number;
  applyBurnPctPerSec?: number;
  applyArmorShred?: number;
  spawnClusterCount?: number;
  spawnNapalmZone?: boolean;
  triggerChainArc?: boolean;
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
  evolution: TurretEvolutionId | null;
  shotsFiredCount: number;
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
  nextBeaconDelayMs: number;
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
  speedMultiplier: SpeedMultiplier;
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
  autoDeployDrops: boolean;
  deployedUnits: DeployedUnitEntity[];
  hazardZones: HazardZoneEntity[];
  enemyBeacons: EnemyBeaconEntity[];
  pendingBarrageShells: PendingBarrageShell[];
  pendingGunshipPasses: PendingGunshipPass[];
  enemies: EnemyEntity[];
  projectiles: ProjectileEntity[];
  directives: Record<DirectiveId, number>;
  directivesClaimedCount: number;
  pendingDirectiveChoices: DirectiveId[] | null;
  mainShotCounter: number;
  stratagemCharge: number; // 0..100
  detectorAngleRad: number;
  detectorDirection: 1 | -1;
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
  | {
      type: 'EVOLVE_TURRET';
      payload: { slotIndex: TurretSlotIndex; evolution: TurretEvolutionId };
    }
  | { type: 'CHOOSE_DIRECTIVE'; payload: { directiveId: DirectiveId } }
  | { type: 'UPGRADE_WALL'; payload: { stat: WallUpgradeStat; count?: number } }
  | { type: 'UNLOCK_DROP'; payload: { dropType: DropUnitType } }
  | { type: 'UPGRADE_DROP'; payload: { dropType: DropUnitType; count?: number } }
  | { type: 'DEPLOY_DROP'; payload: { dropType: DropUnitType; x?: number; y?: number } }
  | { type: 'TOGGLE_AUTO_DEPLOY_DROPS' }
  | {
      type: 'CAST_STRATAGEM';
      payload: { stratagemId: StratagemId; overcharged: boolean };
    }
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
      unitType: AutomatonUnitType | DropUnitType | 'volatile';
    }
  | {
      type: 'ARC_STRUCK';
      points: Vector2D[];
    }
  | {
      type: 'BEACON_SPAWNED';
      beaconId: string;
      beaconType: EnemyBeaconType;
      x: number;
      y: number;
    }
  | {
      type: 'BEACON_DESTROYED';
      beaconId: string;
      beaconType: EnemyBeaconType;
      x: number;
      y: number;
      scrap: number;
    }
  | {
      type: 'HELLPOD_LANDED';
      x: number;
      y: number;
      squadSize: number;
    }
  | {
      type: 'EAGLE_STRAFED';
      y: number;
      damageToWall: number;
    }
  | {
      type: 'STRATAGEM_CAST';
      stratagemId: StratagemId;
      overcharged: boolean;
    }
  | {
      type: 'EMP_WAVE_TRIGGERED';
      overcharged: boolean;
    }
  | {
      type: 'GUNSHIP_SWEPT';
      y: number;
      overcharged: boolean;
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
  evolution?: TurretEvolutionId | null;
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
  directives?: Partial<Record<DirectiveId, number>>;
  directivesClaimedCount?: number;
  wallUpgrades: {
    levelHp: number;
    levelArmor: number;
    levelRegen: number;
  };
  settings: {
    alwaysAutoFire: boolean;
    soundMuted: boolean;
    autoDeployDrops?: boolean;
  };
  lifetimeStats: GameStats;
  lastSavedAt: number;
}
