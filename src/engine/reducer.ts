import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  buildWaveSpawnQueue,
  DEFAULT_AIM_RAD,
  DROP_UNIT_CONFIGS,
  getDropConfig,
  MAX_UPGRADE_LEVEL,
  MULTI_SHOT_TIERS,
  TURRET_ARCHETYPES,
  WALL_Y,
} from './config';
import {
  clampAimAngle,
  computeDropUnitCombatStats,
  computeMainTowerStats,
  computeTurretStats,
  computeWallStats,
  getDropUnlockCost,
  getDropUpgradeCost,
  getMainTowerSingleCost,
  getTurretSingleCost,
  getTurretUnlockCost,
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
    deployedUnits: [],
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

function chooseOptimalDropPoint(
  state: GameState,
  defaultY: number,
  explicitX?: number,
  explicitY?: number,
): { x: number; y: number } {
  if (explicitX !== undefined && explicitY !== undefined) {
    return {
      x: Math.max(44, Math.min(ARENA_WIDTH - 44, explicitX)),
      y: Math.max(140, Math.min(WALL_Y - 56, explicitY)),
    };
  }

  // Pick the most threatening/clustered living enemy in the upper/mid arena
  const live = state.enemies.filter((e) => e.hp > 0 && e.y > 40);
  if (live.length === 0) {
    return { x: ARENA_WIDTH / 2, y: defaultY };
  }

  let bestEnemy = live[0]!;
  let bestScore = -1;
  for (let i = 0; i < live.length; i++) {
    const candidate = live[i]!;
    let clusterScore = candidate.y * 0.01 + (candidate.type === 'orbital_commander' ? 5 : 1);
    for (let j = 0; j < live.length; j++) {
      const other = live[j]!;
      const dx = candidate.x - other.x;
      const dy = candidate.y - other.y;
      if (dx * dx + dy * dy <= 90 * 90) {
        clusterScore += 1;
      }
    }
    if (clusterScore > bestScore) {
      bestScore = clusterScore;
      bestEnemy = candidate;
    }
  }

  return {
    x: Math.max(48, Math.min(ARENA_WIDTH - 48, bestEnemy.x)),
    y: Math.max(160, Math.min(WALL_Y - 58, Math.max(defaultY - 60, bestEnemy.y))),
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

      const derived = computeTurretStats(slotIndex, nextLevels);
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
      if (state.phase !== 'playing') return { state, events: [] };
      const { dropType } = action.payload;
      const idx = state.dropSlots.findIndex((d) => d.dropType === dropType);
      if (idx < 0) return { state, events: [] };
      const slot = state.dropSlots[idx]!;
      if (!slot.isUnlocked || slot.currentCooldownMs > 0) return { state, events: [] };

      const cfg = getDropConfig(dropType);
      const combat = computeDropUnitCombatStats(dropType, slot.level);
      const landing = chooseOptimalDropPoint(
        state,
        cfg.defaultDropY,
        action.payload.x,
        action.payload.y,
      );

      let nextEntityId = state.nextEntityId;
      const unitId = `d_${nextEntityId++}`;
      const deployedUnit = {
        id: unitId,
        unitType: dropType,
        x: landing.x,
        y: landing.y,
        radius: cfg.radius,
        hp: combat.maxHp,
        maxHp: combat.maxHp,
        armor: cfg.armor,
        damage: combat.damage,
        range: cfg.range,
        cooldownMs: combat.attackCooldownMs,
        currentCooldownMs: 200,
        splashRadius: cfg.splashRadius,
        armorPenetration: cfg.armorPenetration,
        projectileSpeed: cfg.projectileSpeed,
        angleRad: -Math.PI / 2,
        targetId: null,
        spawnTimerMs: cfg.fabricatesDrones ? 2200 : 0,
        lifetimeRemainingMs: cfg.lifetimeMs,
        maxLifetimeMs: cfg.lifetimeMs,
      };

      // Orbital drop impact shockwave damages nearby enemies
      const events: GameEvent[] = [
        {
          type: 'DROP_LANDED',
          dropType,
          x: landing.x,
          y: landing.y,
          impactRadius: cfg.impactRadius,
        },
        {
          type: 'SPLASH_DETONATED',
          x: landing.x,
          y: landing.y,
          radius: cfg.impactRadius,
          unitType: dropType,
        },
      ];

      let scrap = state.scrap;
      let waveKilled = state.wave.enemiesKilledThisWave;
      let waveScrap = state.wave.scrapEarnedThisWave;
      let lifetimeKills = state.stats.lifetimeKills;
      let lifetimeScrap = state.stats.lifetimeScrapEarned;
      let totalDamageDealt = state.stats.totalDamageDealt;

      const updatedEnemies = state.enemies.map((e) => ({ ...e }));
      for (let i = 0; i < updatedEnemies.length; i++) {
        const enemy = updatedEnemies[i]!;
        if (enemy.hp <= 0) continue;
        const dx = enemy.x - landing.x;
        const dy = enemy.y - landing.y;
        const rad = cfg.impactRadius + enemy.radius;
        if (dx * dx + dy * dy <= rad * rad) {
          const dmg = Math.max(1, Math.round(combat.impactDamage * (1 - enemy.armor * 0.5)));
          enemy.hp -= dmg;
          totalDamageDealt += dmg;
          events.push({
            type: 'ENEMY_HIT',
            enemyId: enemy.id,
            x: enemy.x,
            y: enemy.y,
            damage: dmg,
            isCrit: true,
            isSplash: true,
          });
          if (enemy.hp <= 0) {
            scrap += enemy.scrapValue;
            waveScrap += enemy.scrapValue;
            waveKilled += 1;
            lifetimeKills += 1;
            lifetimeScrap += enemy.scrapValue;
            events.push({
              type: 'ENEMY_KILLED',
              enemyId: enemy.id,
              enemyType: enemy.type,
              x: enemy.x,
              y: enemy.y,
              scrap: enemy.scrapValue,
            });
          }
        }
      }

      const nextDrops = [...state.dropSlots] as GameState['dropSlots'];
      nextDrops[idx] = {
        ...slot,
        currentCooldownMs: slot.cooldownMs,
      };

      return {
        state: {
          ...state,
          scrap,
          nextEntityId,
          dropSlots: nextDrops,
          deployedUnits: [...state.deployedUnits, deployedUnit],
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
            totalDropsDeployed: state.stats.totalDropsDeployed + 1,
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
      }) as GameState['turretSlots'];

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
          dropSlots: hydratedDrops,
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
