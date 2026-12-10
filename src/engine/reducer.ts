import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  buildWaveSpawnQueue,
  DEFAULT_AIM_RAD,
  TURRET_ARCHETYPES,
} from './config';
import {
  clampAimAngle,
  computeMainTowerStats,
  computeTurretStats,
  computeWallStats,
  getMainTowerUpgradeCost,
  getTurretUnlockCost,
  getTurretUpgradeCost,
  getWallUpgradeCost,
} from './selectors';
import type {
  GameAction,
  GameEvent,
  GameState,
  TurretSlotIndex,
  TurretSlotState,
} from './types';

function createInitialTurretSlot(slotIndex: TurretSlotIndex): TurretSlotState {
  const archetype = TURRET_ARCHETYPES[slotIndex];
  const stats = computeTurretStats(slotIndex, {
    damageLevel: 1,
    fireRateLevel: 1,
    rangeLevel: 1,
  });

  return {
    slotIndex,
    unitType: archetype.unitType,
    isUnlocked: false,
    level: stats.level,
    damageLevel: 1,
    fireRateLevel: 1,
    rangeLevel: 1,
    x: archetype.x,
    y: archetype.y,
    range: stats.range,
    damage: stats.damage,
    cooldownMs: stats.cooldownMs,
    currentCooldownMs: 0,
    angleRad: DEFAULT_AIM_RAD,
    targetId: null,
    targetingPriority: archetype.defaultPriority,
    splashRadius: stats.splashRadius,
  };
}

export function createInitialState(): GameState {
  const wallStats = computeWallStats({ levelHp: 1, levelArmor: 1, levelRegen: 1 });
  const towerStats = computeMainTowerStats({
    damageLevel: 1,
    fireRateLevel: 1,
    speedLevel: 1,
    critLevel: 1,
    multiShotLevel: 0,
  });

  return {
    arenaWidth: ARENA_WIDTH,
    arenaHeight: ARENA_HEIGHT,
    phase: 'idle',
    scrap: 0,
    speedMultiplier: 1,
    nextEntityId: 1,
    aim: {
      isAiming: false,
      aimAngleRad: DEFAULT_AIM_RAD,
      alwaysAutoFire: false,
    },
    wall: {
      hp: wallStats.maxHp,
      maxHp: wallStats.maxHp,
      armor: wallStats.armor,
      hpRegenPerSec: wallStats.hpRegenPerSec,
      levelHp: 1,
      levelArmor: 1,
      levelRegen: 1,
    },
    mainTower: {
      damageLevel: 1,
      fireRateLevel: 1,
      speedLevel: 1,
      critLevel: 1,
      multiShotLevel: 0,
      damage: towerStats.damage,
      cooldownMs: towerStats.cooldownMs,
      currentCooldownMs: 0,
      projectileSpeed: towerStats.projectileSpeed,
      critChance: towerStats.critChance,
      projectileCount: towerStats.projectileCount,
      pierceCount: towerStats.pierceCount,
    },
    turretSlots: [
      createInitialTurretSlot(0),
      createInitialTurretSlot(1),
      createInitialTurretSlot(2),
      createInitialTurretSlot(3),
    ],
    enemies: [],
    projectiles: [],
    wave: {
      currentWave: 1,
      highestWave: 0,
      totalEnemiesInWave: 0,
      enemiesSpawnedCount: 0,
      enemiesKilledThisWave: 0,
      scrapEarnedThisWave: 0,
      lastWaveClearBonus: 0,
      lastConsolationScrap: 0,
      spawnQueue: [],
      nextSpawnDelayMs: 0,
    },
    stats: {
      lifetimeKills: 0,
      lifetimeScrapEarned: 0,
      totalShotsFired: 0,
      totalDamageDealt: 0,
    },
  };
}

function launchWave(state: GameState, targetWave: number): GameState {
  const safeWave = Math.max(1, Math.floor(targetWave));
  const queue = buildWaveSpawnQueue(safeWave);
  const resetSlots = state.turretSlots.map((slot) => ({
    ...slot,
    currentCooldownMs: 0,
    targetId: null,
  })) as [TurretSlotState, TurretSlotState, TurretSlotState, TurretSlotState];

  return {
    ...state,
    phase: 'playing',
    wall: {
      ...state.wall,
      hp: state.wall.maxHp,
    },
    mainTower: {
      ...state.mainTower,
      currentCooldownMs: 0,
    },
    turretSlots: resetSlots,
    enemies: [],
    projectiles: [],
    wave: {
      ...state.wave,
      currentWave: safeWave,
      totalEnemiesInWave: queue.length,
      enemiesSpawnedCount: 0,
      enemiesKilledThisWave: 0,
      scrapEarnedThisWave: 0,
      lastWaveClearBonus: 0,
      lastConsolationScrap: 0,
      spawnQueue: queue,
      nextSpawnDelayMs: 350,
    },
  };
}

export function reduceWithEvents(
  state: GameState,
  action: GameAction,
): { state: GameState; events: GameEvent[] } {
  switch (action.type) {
    case 'AIM_START':
      return {
        state: {
          ...state,
          aim: {
            ...state.aim,
            isAiming: true,
            aimAngleRad: clampAimAngle(action.payload.angleRad),
          },
        },
        events: [],
      };

    case 'AIM_MOVE':
      return {
        state: {
          ...state,
          aim: {
            ...state.aim,
            aimAngleRad: clampAimAngle(action.payload.angleRad),
          },
        },
        events: [],
      };

    case 'AIM_END':
      return {
        state: {
          ...state,
          aim: {
            ...state.aim,
            isAiming: false,
          },
        },
        events: [],
      };

    case 'TOGGLE_AUTO_FIRE':
      return {
        state: {
          ...state,
          aim: {
            ...state.aim,
            alwaysAutoFire: !state.aim.alwaysAutoFire,
          },
        },
        events: [],
      };

    case 'START_WAVE': {
      if (state.phase !== 'idle' && state.phase !== 'wave_clear' && state.phase !== 'defeat') {
        return { state, events: [] };
      }
      return { state: launchWave(state, state.wave.currentWave), events: [] };
    }

    case 'ADVANCE_WAVE': {
      if (state.phase !== 'wave_clear') {
        return { state, events: [] };
      }
      return { state: launchWave(state, state.wave.currentWave + 1), events: [] };
    }

    case 'RETRY_WAVE': {
      if (state.phase !== 'defeat' && state.phase !== 'paused') {
        return { state, events: [] };
      }
      return { state: launchWave(state, state.wave.currentWave), events: [] };
    }

    case 'TOGGLE_SPEED':
      return {
        state: {
          ...state,
          speedMultiplier: state.speedMultiplier === 1 ? 2 : 1,
        },
        events: [],
      };

    case 'SET_PAUSED': {
      if (action.payload.paused) {
        if (state.phase !== 'playing') return { state, events: [] };
        return {
          state: {
            ...state,
            phase: 'paused',
            aim: { ...state.aim, isAiming: false },
          },
          events: [],
        };
      }
      if (state.phase !== 'paused') return { state, events: [] };
      return {
        state: {
          ...state,
          phase: 'playing',
        },
        events: [],
      };
    }

    case 'UPGRADE_MAIN_TOWER': {
      const { stat } = action.payload;
      const cost = getMainTowerUpgradeCost(state.mainTower, stat);
      if (cost === null || state.scrap < cost) {
        return { state, events: [] };
      }

      const nextLevels = {
        damageLevel: state.mainTower.damageLevel + (stat === 'damage' ? 1 : 0),
        fireRateLevel: state.mainTower.fireRateLevel + (stat === 'fireRate' ? 1 : 0),
        speedLevel: state.mainTower.speedLevel + (stat === 'speed' ? 1 : 0),
        critLevel: state.mainTower.critLevel + (stat === 'crit' ? 1 : 0),
        multiShotLevel: state.mainTower.multiShotLevel + (stat === 'multiShot' ? 1 : 0),
      };
      const derived = computeMainTowerStats(nextLevels);

      return {
        state: {
          ...state,
          scrap: state.scrap - cost,
          mainTower: {
            ...state.mainTower,
            ...nextLevels,
            ...derived,
          },
        },
        events: [{ type: 'UPGRADE_PURCHASED', category: `main_${stat}`, cost }],
      };
    }

    case 'UNLOCK_TURRET': {
      const { slotIndex } = action.payload;
      const currentSlot = state.turretSlots[slotIndex];
      if (currentSlot.isUnlocked) {
        return { state, events: [] };
      }
      const cost = getTurretUnlockCost(slotIndex);
      if (state.scrap < cost) {
        return { state, events: [] };
      }

      const nextSlots = [...state.turretSlots] as [
        TurretSlotState,
        TurretSlotState,
        TurretSlotState,
        TurretSlotState,
      ];
      nextSlots[slotIndex] = {
        ...currentSlot,
        isUnlocked: true,
        currentCooldownMs: 0,
      };

      return {
        state: {
          ...state,
          scrap: state.scrap - cost,
          turretSlots: nextSlots,
        },
        events: [
          {
            type: 'UPGRADE_PURCHASED',
            category: `unlock_${currentSlot.unitType}`,
            cost,
          },
        ],
      };
    }

    case 'UPGRADE_TURRET': {
      const { slotIndex, stat } = action.payload;
      const currentSlot = state.turretSlots[slotIndex];
      const cost = getTurretUpgradeCost(currentSlot, stat);
      if (cost === null || state.scrap < cost) {
        return { state, events: [] };
      }

      const nextLevels = {
        damageLevel: currentSlot.damageLevel + (stat === 'damage' ? 1 : 0),
        fireRateLevel: currentSlot.fireRateLevel + (stat === 'fireRate' ? 1 : 0),
        rangeLevel: currentSlot.rangeLevel + (stat === 'range' ? 1 : 0),
      };
      const derived = computeTurretStats(slotIndex, nextLevels);

      const nextSlots = [...state.turretSlots] as [
        TurretSlotState,
        TurretSlotState,
        TurretSlotState,
        TurretSlotState,
      ];
      nextSlots[slotIndex] = {
        ...currentSlot,
        ...nextLevels,
        ...derived,
      };

      return {
        state: {
          ...state,
          scrap: state.scrap - cost,
          turretSlots: nextSlots,
        },
        events: [
          {
            type: 'UPGRADE_PURCHASED',
            category: `turret_${slotIndex}_${stat}`,
            cost,
          },
        ],
      };
    }

    case 'SET_TURRET_PRIORITY': {
      const { slotIndex, priority } = action.payload;
      const currentSlot = state.turretSlots[slotIndex];
      if (currentSlot.targetingPriority === priority) {
        return { state, events: [] };
      }
      const nextSlots = [...state.turretSlots] as [
        TurretSlotState,
        TurretSlotState,
        TurretSlotState,
        TurretSlotState,
      ];
      nextSlots[slotIndex] = {
        ...currentSlot,
        targetingPriority: priority,
        targetId: null,
      };
      return {
        state: {
          ...state,
          turretSlots: nextSlots,
        },
        events: [],
      };
    }

    case 'UPGRADE_WALL': {
      const { stat } = action.payload;
      const cost = getWallUpgradeCost(state.wall, stat);
      if (cost === null || state.scrap < cost) {
        return { state, events: [] };
      }

      const nextLevels = {
        levelHp: state.wall.levelHp + (stat === 'maxHp' ? 1 : 0),
        levelArmor: state.wall.levelArmor + (stat === 'armor' ? 1 : 0),
        levelRegen: state.wall.levelRegen + (stat === 'regen' ? 1 : 0),
      };
      const derived = computeWallStats(nextLevels);
      const hpDelta = derived.maxHp - state.wall.maxHp;

      return {
        state: {
          ...state,
          scrap: state.scrap - cost,
          wall: {
            ...state.wall,
            ...nextLevels,
            ...derived,
            hp: Math.min(derived.maxHp, state.wall.hp + Math.max(0, hpDelta)),
          },
        },
        events: [{ type: 'UPGRADE_PURCHASED', category: `wall_${stat}`, cost }],
      };
    }

    case 'HYDRATE_SAVE': {
      const { progress } = action.payload;
      const base = createInitialState();

      const towerLevels = {
        damageLevel: Math.max(1, progress.mainTowerUpgrades.damageLevel),
        fireRateLevel: Math.max(1, progress.mainTowerUpgrades.fireRateLevel),
        speedLevel: Math.max(1, progress.mainTowerUpgrades.speedLevel),
        critLevel: Math.max(1, progress.mainTowerUpgrades.critLevel),
        multiShotLevel: Math.max(0, progress.mainTowerUpgrades.multiShotLevel),
      };
      const towerStats = computeMainTowerStats(towerLevels);

      const wallLevels = {
        levelHp: Math.max(1, progress.wallUpgrades.levelHp),
        levelArmor: Math.max(1, progress.wallUpgrades.levelArmor),
        levelRegen: Math.max(1, progress.wallUpgrades.levelRegen),
      };
      const wallStats = computeWallStats(wallLevels);

      const hydratedSlots = base.turretSlots.map((defaultSlot) => {
        const saved = progress.turretSlots.find((s) => s.slotIndex === defaultSlot.slotIndex);
        if (!saved) return defaultSlot;

        const dmgLvl = Math.max(1, saved.damageLevel ?? saved.level ?? 1);
        const frLvl = Math.max(1, saved.fireRateLevel ?? saved.level ?? 1);
        const rngLvl = Math.max(1, saved.rangeLevel ?? saved.level ?? 1);
        const derived = computeTurretStats(defaultSlot.slotIndex, {
          damageLevel: dmgLvl,
          fireRateLevel: frLvl,
          rangeLevel: rngLvl,
        });

        return {
          ...defaultSlot,
          isUnlocked: Boolean(saved.isUnlocked),
          damageLevel: dmgLvl,
          fireRateLevel: frLvl,
          rangeLevel: rngLvl,
          ...derived,
          targetingPriority: saved.targetingPriority ?? defaultSlot.targetingPriority,
        };
      }) as [TurretSlotState, TurretSlotState, TurretSlotState, TurretSlotState];

      const currentWave = Math.max(1, Math.floor(progress.currentWave));
      const highestWave = Math.max(0, Math.floor(progress.highestWave));

      return {
        state: {
          ...base,
          phase: 'idle',
          scrap: Math.max(0, Math.floor(progress.scrap)),
          aim: {
            ...base.aim,
            alwaysAutoFire: Boolean(progress.settings.alwaysAutoFire),
          },
          wall: {
            ...wallLevels,
            ...wallStats,
            hp: wallStats.maxHp,
          },
          mainTower: {
            ...towerLevels,
            ...towerStats,
            currentCooldownMs: 0,
          },
          turretSlots: hydratedSlots,
          wave: {
            ...base.wave,
            currentWave,
            highestWave,
          },
          stats: {
            lifetimeKills: Math.max(0, progress.lifetimeStats.lifetimeKills),
            lifetimeScrapEarned: Math.max(0, progress.lifetimeStats.lifetimeScrapEarned),
            totalShotsFired: Math.max(0, progress.lifetimeStats.totalShotsFired),
            totalDamageDealt: Math.max(0, progress.lifetimeStats.totalDamageDealt),
          },
        },
        events: [],
      };
    }

    case 'RESET_SAVE':
      return { state: createInitialState(), events: [] };
  }
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  return reduceWithEvents(state, action).state;
}
