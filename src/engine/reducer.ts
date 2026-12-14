import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  buildWaveSpawnQueue,
  DEFAULT_AIM_RAD,
  DROP_UNIT_CONFIGS,
  getDropConfig,
  MAX_DIRECTIVE_RANK,
  MAX_UPGRADE_LEVEL,
  MULTI_SHOT_TIERS,
  SPEED_MULTIPLIERS,
  STRATAGEM_INITIAL_CHARGE,
  STRATAGEM_MAX_CHARGE,
  STRATAGEM_OVERCHARGE_REFUND,
  TURRET_ARCHETYPES,
  TURRET_EVOLUTIONS,
} from './config';
import { executeOrbitalDrop } from './drops';
import {
  canEvolveTurret,
  clampAimAngle,
  computeDropUnitCombatStats,
  computeMainTowerStats,
  computeTurretStats,
  computeWallStats,
  createEmptyDirectives,
  getAvailableDirectiveChoices,
  getDropUnlockCost,
  getDropUpgradeCost,
  getMainTowerSingleCost,
  getTurretSingleCost,
  getTurretUnlockCost,
  getUnclaimedDirectiveCount,
  getWallSingleCost,
  isDropWaveUnlocked,
  isTurretWaveUnlocked,
} from './selectors';
import type {
  DropSlotState,
  DropUnitType,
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
    evolution: null,
    shotsFiredCount: 0,
  };
}

function createInitialDropSlot(dropType: DropUnitType): DropSlotState {
  const cfg = getDropConfig(dropType);
  return {
    dropType,
    isUnlocked: false,
    level: 1,
    cooldownMs: cfg.cooldownMs,
    currentCooldownMs: 0,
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
      alwaysAutoFire: true,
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
      ...towerStats,
      currentCooldownMs: 0,
    },
    turretSlots: [
      createInitialTurretSlot(0),
      createInitialTurretSlot(1),
      createInitialTurretSlot(2),
      createInitialTurretSlot(3),
      createInitialTurretSlot(4),
      createInitialTurretSlot(5),
    ],
    dropSlots: [
      createInitialDropSlot(DROP_UNIT_CONFIGS[0].dropType),
      createInitialDropSlot(DROP_UNIT_CONFIGS[1].dropType),
      createInitialDropSlot(DROP_UNIT_CONFIGS[2].dropType),
      createInitialDropSlot(DROP_UNIT_CONFIGS[3].dropType),
    ],
    autoDeployDrops: false,
    deployedUnits: [],
    hazardZones: [],
    enemyBeacons: [],
    pendingBarrageShells: [],
    pendingGunshipPasses: [],
    enemies: [],
    projectiles: [],
    directives: createEmptyDirectives(),
    directivesClaimedCount: 0,
    pendingDirectiveChoices: null,
    mainShotCounter: 0,
    stratagemCharge: STRATAGEM_INITIAL_CHARGE,
    detectorAngleRad: DEFAULT_AIM_RAD,
    detectorDirection: 1,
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
      nextBeaconDelayMs: 0,
    },
    stats: {
      lifetimeKills: 0,
      lifetimeScrapEarned: 0,
      totalShotsFired: 0,
      totalDamageDealt: 0,
      totalDropsDeployed: 0,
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
    shotsFiredCount: 0,
  })) as GameState['turretSlots'];

  const resetDrops = state.dropSlots.map((drop) => ({
    ...drop,
    currentCooldownMs: 0,
  })) as GameState['dropSlots'];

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
    dropSlots: resetDrops,
    deployedUnits: [],
    hazardZones: [],
    enemyBeacons: [],
    pendingBarrageShells: [],
    pendingGunshipPasses: [],
    enemies: [],
    projectiles: [],
    mainShotCounter: 0,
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
      nextBeaconDelayMs: safeWave >= 2 ? 5200 : 999999,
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

    case 'TOGGLE_SPEED': {
      const idx = SPEED_MULTIPLIERS.indexOf(state.speedMultiplier);
      const nextSpeed = SPEED_MULTIPLIERS[(idx + 1) % SPEED_MULTIPLIERS.length] ?? 1;
      return {
        state: {
          ...state,
          speedMultiplier: nextSpeed,
        },
        events: [],
      };
    }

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
      const buyCount = Math.max(1, Math.floor(action.payload.count ?? 1));
      let scrapLeft = state.scrap;
      let totalSpent = 0;
      let bought = 0;

      const nextLevels = {
        damageLevel: state.mainTower.damageLevel,
        fireRateLevel: state.mainTower.fireRateLevel,
        speedLevel: state.mainTower.speedLevel,
        critLevel: state.mainTower.critLevel,
        multiShotLevel: state.mainTower.multiShotLevel,
      };

      const maxCap = stat === 'multiShot' ? MULTI_SHOT_TIERS.length : MAX_UPGRADE_LEVEL;

      for (let i = 0; i < buyCount; i++) {
        const curLvl =
          stat === 'damage'
            ? nextLevels.damageLevel
            : stat === 'fireRate'
              ? nextLevels.fireRateLevel
              : stat === 'speed'
                ? nextLevels.speedLevel
                : stat === 'crit'
                  ? nextLevels.critLevel
                  : nextLevels.multiShotLevel;
        if (curLvl >= maxCap) break;
        const cost = getMainTowerSingleCost(stat, curLvl);
        if (cost === null || scrapLeft < cost) break;
        scrapLeft -= cost;
        totalSpent += cost;
        bought += 1;

        if (stat === 'damage') nextLevels.damageLevel += 1;
        else if (stat === 'fireRate') nextLevels.fireRateLevel += 1;
        else if (stat === 'speed') nextLevels.speedLevel += 1;
        else if (stat === 'crit') nextLevels.critLevel += 1;
        else nextLevels.multiShotLevel += 1;
      }

      if (bought === 0) return { state, events: [] };

      const derived = computeMainTowerStats(nextLevels);
      return {
        state: {
          ...state,
          scrap: scrapLeft,
          mainTower: {
            ...state.mainTower,
            ...nextLevels,
            ...derived,
          },
        },
        events: [{ type: 'UPGRADE_PURCHASED', category: `main_${stat}`, cost: totalSpent }],
      };
    }

    case 'UNLOCK_TURRET': {
      const { slotIndex } = action.payload;
      const currentSlot = state.turretSlots[slotIndex];
      if (currentSlot.isUnlocked) return { state, events: [] };
      if (!isTurretWaveUnlocked(state, slotIndex)) return { state, events: [] };
      const cost = getTurretUnlockCost(slotIndex);
      if (state.scrap < cost) return { state, events: [] };

      const nextSlots = [...state.turretSlots] as GameState['turretSlots'];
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
      const buyCount = Math.max(1, Math.floor(action.payload.count ?? 1));
      const currentSlot = state.turretSlots[slotIndex];
      if (!currentSlot.isUnlocked) return { state, events: [] };

      let scrapLeft = state.scrap;
      let totalSpent = 0;
      let bought = 0;

      const nextLevels = {
        damageLevel: currentSlot.damageLevel,
        fireRateLevel: currentSlot.fireRateLevel,
        rangeLevel: currentSlot.rangeLevel,
      };

      for (let i = 0; i < buyCount; i++) {
        const curLvl =
          stat === 'damage'
            ? nextLevels.damageLevel
            : stat === 'fireRate'
              ? nextLevels.fireRateLevel
              : nextLevels.rangeLevel;
        if (curLvl >= MAX_UPGRADE_LEVEL) break;
        const cost = getTurretSingleCost(slotIndex, stat, curLvl);
        if (cost === null || scrapLeft < cost) break;
        scrapLeft -= cost;
        totalSpent += cost;
        bought += 1;

        if (stat === 'damage') nextLevels.damageLevel += 1;
        else if (stat === 'fireRate') nextLevels.fireRateLevel += 1;
        else nextLevels.rangeLevel += 1;
      }

      if (bought === 0) return { state, events: [] };

      const derived = computeTurretStats(slotIndex, nextLevels, currentSlot.evolution);
      const nextSlots = [...state.turretSlots] as GameState['turretSlots'];
      nextSlots[slotIndex] = {
        ...currentSlot,
        ...nextLevels,
        ...derived,
      };

      return {
        state: {
          ...state,
          scrap: scrapLeft,
          turretSlots: nextSlots,
        },
        events: [
          {
            type: 'UPGRADE_PURCHASED',
            category: `turret_${slotIndex}_${stat}`,
            cost: totalSpent,
          },
        ],
      };
    }

    case 'SET_TURRET_PRIORITY': {
      const { slotIndex, priority } = action.payload;
      const currentSlot = state.turretSlots[slotIndex];
      if (currentSlot.targetingPriority === priority) return { state, events: [] };
      const nextSlots = [...state.turretSlots] as GameState['turretSlots'];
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

    case 'EVOLVE_TURRET': {
      const { slotIndex, evolution } = action.payload;
      const currentSlot = state.turretSlots[slotIndex];
      if (!canEvolveTurret(currentSlot)) return { state, events: [] };
      const validOptions = TURRET_EVOLUTIONS[currentSlot.unitType];
      if (!validOptions.some((opt) => opt.id === evolution)) {
        return { state, events: [] };
      }

      const derived = computeTurretStats(
        slotIndex,
        {
          damageLevel: currentSlot.damageLevel,
          fireRateLevel: currentSlot.fireRateLevel,
          rangeLevel: currentSlot.rangeLevel,
        },
        evolution,
      );
      const nextSlots = [...state.turretSlots] as GameState['turretSlots'];
      nextSlots[slotIndex] = {
        ...currentSlot,
        evolution,
        ...derived,
      };
      return {
        state: {
          ...state,
          turretSlots: nextSlots,
        },
        events: [{ type: 'UPGRADE_PURCHASED', category: `evolve_${evolution}`, cost: 0 }],
      };
    }

    case 'CHOOSE_DIRECTIVE': {
      const { directiveId } = action.payload;
      if (
        !state.pendingDirectiveChoices ||
        !state.pendingDirectiveChoices.includes(directiveId)
      ) {
        return { state, events: [] };
      }
      const currentRank = state.directives[directiveId] ?? 0;
      if (currentRank >= MAX_DIRECTIVE_RANK) return { state, events: [] };

      const nextDirectives = {
        ...state.directives,
        [directiveId]: currentRank + 1,
      };
      const nextClaimed = state.directivesClaimedCount + 1;
      const remaining = getUnclaimedDirectiveCount(state.wave.highestWave, nextClaimed);
      const nextChoices =
        remaining > 0
          ? getAvailableDirectiveChoices(nextDirectives, nextClaimed)
          : null;

      return {
        state: {
          ...state,
          directives: nextDirectives,
          directivesClaimedCount: nextClaimed,
          pendingDirectiveChoices: nextChoices,
        },
        events: [
          { type: 'UPGRADE_PURCHASED', category: `directive_${directiveId}`, cost: 0 },
        ],
      };
    }

    case 'UPGRADE_WALL': {
      const { stat } = action.payload;
      const buyCount = Math.max(1, Math.floor(action.payload.count ?? 1));
      let scrapLeft = state.scrap;
      let totalSpent = 0;
      let bought = 0;

      const nextLevels = {
        levelHp: state.wall.levelHp,
        levelArmor: state.wall.levelArmor,
        levelRegen: state.wall.levelRegen,
      };

      for (let i = 0; i < buyCount; i++) {
        const curLvl =
          stat === 'maxHp'
            ? nextLevels.levelHp
            : stat === 'armor'
              ? nextLevels.levelArmor
              : nextLevels.levelRegen;
        if (curLvl >= MAX_UPGRADE_LEVEL) break;
        const cost = getWallSingleCost(stat, curLvl);
        if (cost === null || scrapLeft < cost) break;
        scrapLeft -= cost;
        totalSpent += cost;
        bought += 1;

        if (stat === 'maxHp') nextLevels.levelHp += 1;
        else if (stat === 'armor') nextLevels.levelArmor += 1;
        else nextLevels.levelRegen += 1;
      }

      if (bought === 0) return { state, events: [] };

      const derived = computeWallStats(nextLevels);
      const hpDelta = derived.maxHp - state.wall.maxHp;

      return {
        state: {
          ...state,
          scrap: scrapLeft,
          wall: {
            ...state.wall,
            ...nextLevels,
            ...derived,
            hp: Math.min(derived.maxHp, state.wall.hp + Math.max(0, hpDelta)),
          },
        },
        events: [{ type: 'UPGRADE_PURCHASED', category: `wall_${stat}`, cost: totalSpent }],
      };
    }

    case 'UNLOCK_DROP': {
      const { dropType } = action.payload;
      const idx = state.dropSlots.findIndex((d) => d.dropType === dropType);
      if (idx < 0) return { state, events: [] };
      const current = state.dropSlots[idx]!;
      if (current.isUnlocked) return { state, events: [] };
      if (!isDropWaveUnlocked(state, dropType)) return { state, events: [] };
      const cost = getDropUnlockCost(dropType);
      if (state.scrap < cost) return { state, events: [] };

      const combat = computeDropUnitCombatStats(dropType, 1);
      const nextDrops = [...state.dropSlots] as GameState['dropSlots'];
      nextDrops[idx] = {
        ...current,
        isUnlocked: true,
        cooldownMs: combat.deployCooldownMs,
        currentCooldownMs: 0,
      };

      return {
        state: {
          ...state,
          scrap: state.scrap - cost,
          dropSlots: nextDrops,
        },
        events: [{ type: 'UPGRADE_PURCHASED', category: `unlock_drop_${dropType}`, cost }],
      };
    }

    case 'UPGRADE_DROP': {
      const { dropType } = action.payload;
      const buyCount = Math.max(1, Math.floor(action.payload.count ?? 1));
      const idx = state.dropSlots.findIndex((d) => d.dropType === dropType);
      if (idx < 0) return { state, events: [] };
      const current = state.dropSlots[idx]!;
      if (!current.isUnlocked) return { state, events: [] };

      let scrapLeft = state.scrap;
      let totalSpent = 0;
      let bought = 0;
      let nextLevel = current.level;

      for (let i = 0; i < buyCount; i++) {
        if (nextLevel >= MAX_UPGRADE_LEVEL) break;
        const cost = getDropUpgradeCost({ ...current, level: nextLevel });
        if (cost === null || scrapLeft < cost) break;
        scrapLeft -= cost;
        totalSpent += cost;
        nextLevel += 1;
        bought += 1;
      }

      if (bought === 0) return { state, events: [] };

      const combat = computeDropUnitCombatStats(dropType, nextLevel);
      const nextDrops = [...state.dropSlots] as GameState['dropSlots'];
      nextDrops[idx] = {
        ...current,
        level: nextLevel,
        cooldownMs: combat.deployCooldownMs,
        currentCooldownMs: Math.min(current.currentCooldownMs, combat.deployCooldownMs),
      };

      return {
        state: {
          ...state,
          scrap: scrapLeft,
          dropSlots: nextDrops,
        },
        events: [
          {
            type: 'UPGRADE_PURCHASED',
            category: `upgrade_drop_${dropType}`,
            cost: totalSpent,
          },
        ],
      };
    }

    case 'DEPLOY_DROP': {
      return executeOrbitalDrop(
        state,
        action.payload.dropType,
        action.payload.x,
        action.payload.y,
      );
    }

    case 'TOGGLE_AUTO_DEPLOY_DROPS':
      return {
        state: {
          ...state,
          autoDeployDrops: !state.autoDeployDrops,
        },
        events: [],
      };

    case 'CAST_STRATAGEM': {
      if (state.phase !== 'playing' && state.phase !== 'paused') {
        return { state, events: [] };
      }
      if (state.stratagemCharge < STRATAGEM_MAX_CHARGE) {
        return { state, events: [] };
      }
      const { stratagemId, overcharged } = action.payload;
      const nextCharge = overcharged ? STRATAGEM_OVERCHARGE_REFUND : 0;
      const wavePower = Math.max(
        state.mainTower.damage * 4,
        75 * (1 + 0.35 * (state.wave.currentWave - 1)),
      );
      const events: GameEvent[] = [
        { type: 'STRATAGEM_CAST', stratagemId, overcharged },
      ];

      if (stratagemId === 'orbital_barrage') {
        const count = overcharged ? 11 : 6;
        const radius = overcharged ? 86 : 66;
        const damage = Math.round(wavePower * (overcharged ? 2.4 : 1.7));
        const liveTargets = state.enemies.filter((e) => e.hp > 0);
        const shells = Array.from({ length: count }, (_, idx) => {
          const picked =
            liveTargets.length > 0 ? liveTargets[idx % liveTargets.length] : undefined;
          const x = picked
            ? Math.max(36, Math.min(ARENA_WIDTH - 36, picked.x + ((idx % 3) - 1) * 24))
            : 60 + ((idx * 71) % (ARENA_WIDTH - 120));
          const y = picked
            ? Math.max(90, Math.min(540, picked.y + ((idx % 2) === 0 ? -16 : 16)))
            : 140 + ((idx * 67) % 360);
          return {
            x,
            y,
            delayMs: 80 + idx * (overcharged ? 130 : 190),
            radius,
            damage,
            overcharged,
          };
        });

        return {
          state: {
            ...state,
            phase: 'playing',
            stratagemCharge: nextCharge,
            pendingBarrageShells: [...state.pendingBarrageShells, ...shells],
          },
          events,
        };
      }

      if (stratagemId === 'gunship_sweep') {
        const damage = Math.round(wavePower * (overcharged ? 2.1 : 1.45));
        const passes = overcharged
          ? [
              { y: 240, delayMs: 60, damage, overcharged: true },
              { y: 400, delayMs: 420, damage, overcharged: true },
            ]
          : [{ y: 310, delayMs: 60, damage, overcharged: false }];

        return {
          state: {
            ...state,
            phase: 'playing',
            stratagemCharge: nextCharge,
            pendingGunshipPasses: [...state.pendingGunshipPasses, ...passes],
          },
          events,
        };
      }

      // Jammer EMP Pulse: executes immediately across entire arena!
      const freezeMs = overcharged ? 5500 : 3500;
      const empDamage = Math.round(wavePower * (overcharged ? 1.55 : 0.75));
      const salvageRank = state.directives.salvage_overclock ?? 0;

      let scrap = state.scrap;
      let waveScrap = state.wave.scrapEarnedThisWave;
      let waveKilled = state.wave.enemiesKilledThisWave;
      let lifetimeKills = state.stats.lifetimeKills;
      let lifetimeScrap = state.stats.lifetimeScrapEarned;
      let totalDamageDealt = state.stats.totalDamageDealt;

      // Instantly destroy & claim bounty on ALL active enemy Stratagem Beacons!
      for (let b = 0; b < state.enemyBeacons.length; b++) {
        const beacon = state.enemyBeacons[b]!;
        const bounty = Math.max(
          1,
          Math.round(beacon.scrapBounty * (1 + salvageRank * 0.18)),
        );
        scrap += bounty;
        waveScrap += bounty;
        lifetimeScrap += bounty;
        events.push({
          type: 'BEACON_DESTROYED',
          beaconId: beacon.id,
          beaconType: beacon.beaconType,
          x: beacon.x,
          y: beacon.y,
          scrap: bounty,
        });
      }

      const updatedEnemies = state.enemies.map((e) => {
        const next = { ...e };
        next.slowFactor = Math.max(next.slowFactor, 0.9);
        next.slowRemainingMs = Math.max(next.slowRemainingMs, freezeMs);
        next.armorShred = Math.min(0.35, Math.max(next.armorShred, 0.35));
        next.hp -= empDamage;
        totalDamageDealt += empDamage;
        events.push({
          type: 'ENEMY_HIT',
          enemyId: next.id,
          x: next.x,
          y: next.y,
          damage: empDamage,
          isCrit: overcharged,
          isSplash: true,
        });
        if (next.hp <= 0) {
          const bounty = Math.max(
            1,
            Math.round(next.scrapValue * (1 + salvageRank * 0.18)),
          );
          scrap += bounty;
          waveScrap += bounty;
          waveKilled += 1;
          lifetimeKills += 1;
          lifetimeScrap += bounty;
          events.push({
            type: 'ENEMY_KILLED',
            enemyId: next.id,
            enemyType: next.type,
            x: next.x,
            y: next.y,
            scrap: bounty,
          });
        }
        return next;
      });

      events.push({ type: 'EMP_WAVE_TRIGGERED', overcharged });

      return {
        state: {
          ...state,
          phase: 'playing',
          scrap,
          stratagemCharge: nextCharge,
          enemyBeacons: [],
          enemies: updatedEnemies.filter((e) => e.hp > 0),
          wave: {
            ...state.wave,
            enemiesKilledThisWave: waveKilled,
            scrapEarnedThisWave: waveScrap,
          },
          stats: {
            ...state.stats,
            lifetimeKills,
            lifetimeScrapEarned: lifetimeScrap,
            totalDamageDealt,
          },
        },
        events,
      };
    }

    case 'HYDRATE_SAVE': {
      const { progress } = action.payload;
      const base = createInitialState();

      const towerLevels = {
        damageLevel: Math.max(
          1,
          Math.min(MAX_UPGRADE_LEVEL, progress.mainTowerUpgrades.damageLevel),
        ),
        fireRateLevel: Math.max(
          1,
          Math.min(MAX_UPGRADE_LEVEL, progress.mainTowerUpgrades.fireRateLevel),
        ),
        speedLevel: Math.max(
          1,
          Math.min(MAX_UPGRADE_LEVEL, progress.mainTowerUpgrades.speedLevel),
        ),
        critLevel: Math.max(
          1,
          Math.min(MAX_UPGRADE_LEVEL, progress.mainTowerUpgrades.critLevel),
        ),
        multiShotLevel: Math.max(
          0,
          Math.min(MULTI_SHOT_TIERS.length, progress.mainTowerUpgrades.multiShotLevel),
        ),
      };
      const towerStats = computeMainTowerStats(towerLevels);

      const wallLevels = {
        levelHp: Math.max(1, Math.min(MAX_UPGRADE_LEVEL, progress.wallUpgrades.levelHp)),
        levelArmor: Math.max(
          1,
          Math.min(MAX_UPGRADE_LEVEL, progress.wallUpgrades.levelArmor),
        ),
        levelRegen: Math.max(
          1,
          Math.min(MAX_UPGRADE_LEVEL, progress.wallUpgrades.levelRegen),
        ),
      };
      const wallStats = computeWallStats(wallLevels);

      const hydratedSlots = base.turretSlots.map((defaultSlot) => {
        const saved =
          progress.turretSlots.find((s) => s.unitType === defaultSlot.unitType) ??
          progress.turretSlots.find(
            (s) => !s.unitType && s.slotIndex === defaultSlot.slotIndex,
          );
        if (!saved) return defaultSlot;

        const dmgLvl = Math.max(
          1,
          Math.min(MAX_UPGRADE_LEVEL, saved.damageLevel ?? saved.level ?? 1),
        );
        const frLvl = Math.max(
          1,
          Math.min(MAX_UPGRADE_LEVEL, saved.fireRateLevel ?? saved.level ?? 1),
        );
        const rngLvl = Math.max(
          1,
          Math.min(MAX_UPGRADE_LEVEL, saved.rangeLevel ?? saved.level ?? 1),
        );
        const savedEvolution =
          saved.evolution &&
          TURRET_EVOLUTIONS[defaultSlot.unitType].some((o) => o.id === saved.evolution)
            ? saved.evolution
            : null;
        const derived = computeTurretStats(
          defaultSlot.slotIndex,
          {
            damageLevel: dmgLvl,
            fireRateLevel: frLvl,
            rangeLevel: rngLvl,
          },
          savedEvolution,
        );

        return {
          ...defaultSlot,
          isUnlocked: Boolean(saved.isUnlocked),
          damageLevel: dmgLvl,
          fireRateLevel: frLvl,
          rangeLevel: rngLvl,
          evolution: savedEvolution,
          ...derived,
          targetingPriority: saved.targetingPriority ?? defaultSlot.targetingPriority,
        };
      }) as GameState['turretSlots'];

      const hydratedDirectives = {
        ...createEmptyDirectives(),
        ...(progress.directives ?? {}),
      };
      const claimedCount = Math.max(0, Math.floor(progress.directivesClaimedCount ?? 0));
      const highestWave = Math.max(0, Math.floor(progress.highestWave));
      const pendingChoices =
        getUnclaimedDirectiveCount(highestWave, claimedCount) > 0
          ? getAvailableDirectiveChoices(hydratedDirectives, claimedCount)
          : null;

      const hydratedDrops = base.dropSlots.map((defaultDrop) => {
        const saved = progress.dropSlots?.find(
          (d) => d.dropType === defaultDrop.dropType,
        );
        if (!saved) return defaultDrop;
        const level = Math.max(1, Math.min(MAX_UPGRADE_LEVEL, saved.level ?? 1));
        const combat = computeDropUnitCombatStats(defaultDrop.dropType, level);
        return {
          ...defaultDrop,
          isUnlocked: Boolean(saved.isUnlocked),
          level,
          cooldownMs: combat.deployCooldownMs,
          currentCooldownMs: 0,
        };
      }) as GameState['dropSlots'];

      const currentWave = Math.max(1, Math.floor(progress.currentWave));

      return {
        state: {
          ...base,
          phase: 'idle',
          scrap: Math.max(0, Math.floor(progress.scrap)),
          aim: {
            ...base.aim,
            alwaysAutoFire: true,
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
          dropSlots: hydratedDrops,
          autoDeployDrops: Boolean(progress.settings.autoDeployDrops),
          directives: hydratedDirectives,
          directivesClaimedCount: claimedCount,
          pendingDirectiveChoices: pendingChoices,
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
            totalDropsDeployed: Math.max(
              0,
              progress.lifetimeStats.totalDropsDeployed ?? 0,
            ),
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
