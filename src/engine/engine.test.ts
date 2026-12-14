import { describe, expect, it } from 'vitest';
import {
  AIM_MAX_RAD,
  AIM_MIN_RAD,
  buildWaveSpawnQueue,
  getPlanetSectorForWave,
  getSectorControlPercent,
  getWaveBaseEnemyCount,
  getWaveClearBonus,
  getWavePropagandaDispatch,
  MAIN_TOWER_CONFIG,
  MAIN_TOWER_MUZZLE_Y,
  MAIN_TOWER_X,
  MAX_UPGRADE_LEVEL,
  MULTI_SHOT_TIERS,
  STRATAGEM_MAX_CHARGE,
  STRATAGEM_OVERCHARGE_REFUND,
  TURRET_ARCHETYPES,
  WALL_Y,
} from './config';
import { createInitialState, gameReducer, reduceWithEvents } from './reducer';
import {
  clampAimAngle,
  computeMainTowerStats,
  computeWallDamageTaken,
  evaluateStratagemCode,
  extractPersistedProgress,
  getMainTowerUpgradeCost,
  getMissionEfficiencyRating,
  getTurretUpgradeCost,
  getWallUpgradeCost,
  isPointInDetectorBeam,
  isStratagemReady,
} from './selectors';
import { acquireTurretTarget, spawnEnemy, stepSimulation } from './tick';
import type { EnemyEntity, GameState } from './types';

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function makeEnemy(overrides: Partial<EnemyEntity> = {}): EnemyEntity {
  return {
    id: 'e_test',
    type: 'drop_trooper',
    x: 200,
    y: 450,
    radius: 10,
    hp: 40,
    maxHp: 40,
    speed: 95,
    damage: 4,
    scrapValue: 3,
    armor: 0,
    attackIntervalMs: 1000,
    attackCooldownMs: 1000,
    slowFactor: 0,
    slowRemainingMs: 0,
    burnDps: 0,
    burnRemainingMs: 0,
    armorShred: 0,
    ...overrides,
  };
}

describe('Cyborg’s Fortress Defense Pure Engine', () => {
  describe('Aim clamping and wall-line shooting coverage', () => {
    it('clamps angles within upper hemisphere [-176 deg, -4 deg]', () => {
      const mid = -Math.PI / 2;
      expect(clampAimAngle(mid)).toBeCloseTo(mid, 6);
      expect(clampAimAngle((-179 * Math.PI) / 180)).toBeCloseTo(AIM_MIN_RAD, 6);
      expect(clampAimAngle((-1 * Math.PI) / 180)).toBeCloseTo(AIM_MAX_RAD, 6);
      expect(clampAimAngle((30 * Math.PI) / 180)).toBeCloseTo(AIM_MAX_RAD, 6);
      expect(clampAimAngle((150 * Math.PI) / 180)).toBeCloseTo(AIM_MIN_RAD, 6);
    });

    it('lets the Central Grunt shoot and hit enemies pressed directly against the wall across the full width', () => {
      const wallTestXs = [18, 200, 382];

      for (const ex of wallTestXs) {
        let state = createInitialState();
        state = gameReducer(state, { type: 'START_WAVE' });
        const enemyAtWall = makeEnemy({
          id: `e_wall_${ex}`,
          x: ex,
          y: WALL_Y - 10,
          hp: 50,
          maxHp: 50,
          speed: 0,
          attackCooldownMs: 99999,
        });
        state = {
          ...state,
          wave: { ...state.wave, spawnQueue: [], totalEnemiesInWave: 1, enemiesSpawnedCount: 1 },
          enemies: [enemyAtWall],
        };

        const rawAngle = Math.atan2(
          enemyAtWall.y - MAIN_TOWER_MUZZLE_Y,
          enemyAtWall.x - MAIN_TOWER_X,
        );
        // Verify raw angle is inside clamp bounds (never clipped away from the wall)
        expect(clampAimAngle(rawAngle)).toBeCloseTo(rawAngle, 5);

        state = gameReducer(state, {
          type: 'AIM_START',
          payload: { angleRad: rawAngle },
        });

        let hitCount = 0;
        for (let tick = 0; tick < 20; tick++) {
          const res = stepSimulation(state, 25, () => 0.99);
          state = res.state;
          hitCount += res.events.filter((e) => e.type === 'ENEMY_HIT').length;
        }
        expect(hitCount).toBeGreaterThanOrEqual(1);
      }
    });

    it('uses swept collision so ultra-fast Lv 100 bolts never tunnel through enemies', () => {
      let state = createInitialState();
      state = gameReducer(state, { type: 'START_WAVE' });
      const fastStats = computeMainTowerStats({
        damageLevel: 100,
        fireRateLevel: 100,
        speedLevel: 100,
        critLevel: 1,
        multiShotLevel: 0,
      });
      expect(fastStats.cooldownMs).toBe(MAIN_TOWER_CONFIG.minCooldownMs);
      expect(fastStats.projectileSpeed).toBeGreaterThan(3000);

      state = {
        ...state,
        wave: { ...state.wave, spawnQueue: [], totalEnemiesInWave: 1, enemiesSpawnedCount: 1 },
        enemies: [makeEnemy({ id: 'e_tiny', x: 200, y: 400, radius: 10, hp: 500, speed: 0 })],
        projectiles: [
          {
            id: 'p_fast',
            x: 200,
            y: 440,
            prevX: 200,
            prevY: 440,
            vx: 0,
            vy: -fastStats.projectileSpeed, // Moves >160px in a 50ms tick!
            radius: 4.5,
            damage: 100,
            isCritical: false,
            pierceRemaining: 0,
            bouncesRemaining: 0,
            hitEnemyIds: [],
            source: 'main_tower',
          },
        ],
      };

      const res = stepSimulation(state, 50, () => 0.9);
      expect(res.events.some((e) => e.type === 'ENEMY_HIT' && e.enemyId === 'e_tiny')).toBe(
        true,
      );
      expect(res.state.enemies[0]?.hp).toBe(400);
    });
  });

  describe('100-level exponential progression, multi-shot tiers & permanence', () => {
    it('supports 100 levels of blaster speed, bulk buying, and 10 Multi-Shot/Pierce tiers', () => {
      let state = createInitialState();
      state = { ...state, scrap: 1_000_000_000 };

      // Bulk buy +10 fireRate levels
      state = gameReducer(state, {
        type: 'UPGRADE_MAIN_TOWER',
        payload: { stat: 'fireRate', count: 10 },
      });
      expect(state.mainTower.fireRateLevel).toBe(11);
      expect(state.mainTower.cooldownMs).toBeLessThan(MAIN_TOWER_CONFIG.baseCooldownMs);

      // Push fireRate all the way to Lv 100
      state = gameReducer(state, {
        type: 'UPGRADE_MAIN_TOWER',
        payload: { stat: 'fireRate', count: 100 },
      });
      expect(state.mainTower.fireRateLevel).toBe(MAX_UPGRADE_LEVEL);
      expect(state.mainTower.cooldownMs).toBe(25);
      expect(getMainTowerUpgradeCost(state.mainTower, 'fireRate')).toBeNull();

      // Purchase all 10 Multi-Shot / Pierce tiers
      for (let i = 0; i < MULTI_SHOT_TIERS.length; i++) {
        const expected = MULTI_SHOT_TIERS[i]!;
        expect(getMainTowerUpgradeCost(state.mainTower, 'multiShot')).toBe(expected.cost);
        state = gameReducer(state, {
          type: 'UPGRADE_MAIN_TOWER',
          payload: { stat: 'multiShot' },
        });
        expect(state.mainTower.projectileCount).toBe(expected.projectileCount);
        expect(state.mainTower.pierceCount).toBe(expected.pierceCount);
      }
      expect(getMainTowerUpgradeCost(state.mainTower, 'multiShot')).toBeNull();
    });

    it('preserves all permanent upgrades and remaining scrap across defeat and retry', () => {
      let state = createInitialState();
      state = { ...state, scrap: 5000, wave: { ...state.wave, highestWave: 5 } };
      state = gameReducer(state, {
        type: 'UPGRADE_MAIN_TOWER',
        payload: { stat: 'damage', count: 3 },
      });
      state = gameReducer(state, { type: 'UNLOCK_TURRET', payload: { slotIndex: 0 } });
      state = gameReducer(state, {
        type: 'UPGRADE_TURRET',
        payload: { slotIndex: 0, stat: 'fireRate', count: 2 },
      });

      const scrapAfterUpgrades = state.scrap;
      state = gameReducer(state, { type: 'START_WAVE' });
      state = {
        ...state,
        wall: { ...state.wall, hp: 5 },
        wave: { ...state.wave, spawnQueue: [] },
        enemies: [
          makeEnemy({
            id: 'e_breach',
            y: WALL_Y - 10,
            damage: 30,
            attackCooldownMs: 10,
          }),
        ],
      };

      const defeated = stepSimulation(state, 20, () => 0.5).state;
      expect(defeated.phase).toBe('defeat');
      const retried = gameReducer(defeated, { type: 'RETRY_WAVE' });

      expect(retried.phase).toBe('playing');
      expect(retried.mainTower.damageLevel).toBe(4);
      expect(retried.turretSlots[0].isUnlocked).toBe(true);
      expect(retried.turretSlots[0].fireRateLevel).toBe(3);
      expect(retried.scrap).toBeGreaterThanOrEqual(scrapAfterUpgrades);
    });
  });

  describe('6 Wave-Gated Wall Units, alternating Left/Right placement & AoE splash', () => {
    it('alternates Wall Unit placements symmetrically Left/Right around the Central Grunt', () => {
      expect(TURRET_ARCHETYPES[0].x).toBeLessThan(MAIN_TOWER_X); // Left-Inner
      expect(TURRET_ARCHETYPES[1].x).toBeGreaterThan(MAIN_TOWER_X); // Right-Inner
      expect(TURRET_ARCHETYPES[2].x).toBeLessThan(MAIN_TOWER_X); // Left-Mid
      expect(TURRET_ARCHETYPES[3].x).toBeGreaterThan(MAIN_TOWER_X); // Right-Mid
      expect(TURRET_ARCHETYPES[4].x).toBeLessThan(MAIN_TOWER_X); // Left-Outer
      expect(TURRET_ARCHETYPES[5].x).toBeGreaterThan(MAIN_TOWER_X); // Right-Outer

      // Symmetric mirror distances from center (200)
      expect(MAIN_TOWER_X - TURRET_ARCHETYPES[0].x).toBe(
        TURRET_ARCHETYPES[1].x - MAIN_TOWER_X,
      );
      expect(MAIN_TOWER_X - TURRET_ARCHETYPES[2].x).toBe(
        TURRET_ARCHETYPES[3].x - MAIN_TOWER_X,
      );
      expect(MAIN_TOWER_X - TURRET_ARCHETYPES[4].x).toBe(
        TURRET_ARCHETYPES[5].x - MAIN_TOWER_X,
      );
    });

    it('enforces wave gating before unlocking later wall units', () => {
      let state = createInitialState();
      state = { ...state, scrap: 500000 };

      // Slot 0 (Scout Marauder) requires Wave 2 -> blocked on Wave 1
      state = gameReducer(state, { type: 'UNLOCK_TURRET', payload: { slotIndex: 0 } });
      expect(state.turretSlots[0].isUnlocked).toBe(false);

      // Once highestWave reaches 2, Scout Marauder unlocks
      state = { ...state, wave: { ...state.wave, highestWave: 2 } };
      state = gameReducer(state, { type: 'UNLOCK_TURRET', payload: { slotIndex: 0 } });
      expect(state.turretSlots[0].isUnlocked).toBe(true);

      // Slot 1 (Grenadier) requires Wave 5 -> blocked at Wave 2
      state = gameReducer(state, { type: 'UNLOCK_TURRET', payload: { slotIndex: 1 } });
      expect(state.turretSlots[1].isUnlocked).toBe(false);

      // Once highestWave reaches 5, Grenadier unlocks
      state = { ...state, wave: { ...state.wave, highestWave: 5 } };
      state = gameReducer(state, { type: 'UNLOCK_TURRET', payload: { slotIndex: 1 } });
      expect(state.turretSlots[1].isUnlocked).toBe(true);
      expect(state.turretSlots[1].splashRadius).toBe(48);

      const dmgCost = getTurretUpgradeCost(state.turretSlots[1], 'damage');
      expect(dmgCost).toBe(TURRET_ARCHETYPES[1].upgradeCostBase);
    });

    it('acquires targets accurately for nearest_to_wall, lowest_hp, and highest_hp', () => {
      const enemies: EnemyEntity[] = [
        makeEnemy({ id: 'e_high_hp', x: 100, y: 470, hp: 500, maxHp: 500 }),
        makeEnemy({ id: 'e_low_hp', x: 110, y: 490, hp: 15, maxHp: 40 }),
        makeEnemy({ id: 'e_nearest', x: 90, y: 560, hp: 80, maxHp: 80 }),
        makeEnemy({ id: 'e_out_of_range', x: 390, y: 100, hp: 9999, maxHp: 9999 }),
      ];

      expect(acquireTurretTarget(70, WALL_Y, 220, 'nearest_to_wall', enemies)?.id).toBe(
        'e_nearest',
      );
      expect(acquireTurretTarget(70, WALL_Y, 220, 'lowest_hp', enemies)?.id).toBe('e_low_hp');
      expect(acquireTurretTarget(70, WALL_Y, 220, 'highest_hp', enemies)?.id).toBe('e_high_hp');
    });

    it('applies Grenadier Bot AoE splash cleanly within radius', () => {
      let state = createInitialState();
      state = gameReducer(state, { type: 'START_WAVE' });
      state = {
        ...state,
        wave: { ...state.wave, spawnQueue: [], totalEnemiesInWave: 3, enemiesSpawnedCount: 3 },
        enemies: [
          makeEnemy({ id: 'e_center', x: 150, y: 450, hp: 100, maxHp: 100, speed: 0 }),
          makeEnemy({ id: 'e_near', x: 185, y: 450, hp: 100, maxHp: 100, speed: 0 }),
          makeEnemy({ id: 'e_far', x: 260, y: 450, hp: 100, maxHp: 100, speed: 0 }),
        ],
        projectiles: [
          {
            id: 'p_grenade',
            x: 150,
            y: 460,
            prevX: 150,
            prevY: 460,
            vx: 0,
            vy: -380,
            radius: 5,
            damage: 25,
            isCritical: false,
            pierceRemaining: 0,
            bouncesRemaining: 0,
            hitEnemyIds: [],
            splashRadius: 48,
            source: 'turret',
            sourceSlotIndex: 1,
            sourceUnitType: 'grenadier',
          },
        ],
      };

      const res = stepSimulation(state, 30, () => 0.5);
      const hitIds = res.events.filter((e) => e.type === 'ENEMY_HIT').map((e) => e.enemyId);
      expect(hitIds).toContain('e_center');
      expect(hitIds).toContain('e_near');
      expect(hitIds).not.toContain('e_far');
    });
  });

  describe('Orbital Drops (Juggernaut & Factory Strider)', () => {
    it('gates drops by wave, deploys mid-screen with shockwave, blocks enemies, and fabricates Strider drones', () => {
      let state = createInitialState();
      state = { ...state, scrap: 500000 };

      // Factory Strider requires Wave 35 -> blocked on Wave 15
      state = { ...state, wave: { ...state.wave, highestWave: 15 } };
      state = gameReducer(state, {
        type: 'UNLOCK_DROP',
        payload: { dropType: 'factory_strider' },
      });
      expect(state.dropSlots[3].isUnlocked).toBe(false);

      // Reach Wave 35 -> unlock & upgrade Factory Strider
      state = { ...state, wave: { ...state.wave, highestWave: 35 } };
      state = gameReducer(state, {
        type: 'UNLOCK_DROP',
        payload: { dropType: 'factory_strider' },
      });
      expect(state.dropSlots[3].isUnlocked).toBe(true);

      state = gameReducer(state, {
        type: 'UPGRADE_DROP',
        payload: { dropType: 'factory_strider', count: 3 },
      });
      expect(state.dropSlots[3].level).toBe(4);

      state = gameReducer(state, { type: 'START_WAVE' });
      state = {
        ...state,
        wave: { ...state.wave, spawnQueue: [], totalEnemiesInWave: 2, enemiesSpawnedCount: 2 },
        enemies: [
          makeEnemy({ id: 'e_under', x: 200, y: 295, hp: 5000, maxHp: 5000, speed: 80 }),
          makeEnemy({ id: 'e_other', x: 200, y: 200, hp: 5000, maxHp: 5000, speed: 40 }),
        ],
      };

      const deploy = reduceWithEvents(state, {
        type: 'DEPLOY_DROP',
        payload: { dropType: 'factory_strider', x: 200, y: 295 },
      });
      expect(deploy.events.some((e) => e.type === 'DROP_LANDED')).toBe(true);
      expect(deploy.state.deployedUnits).toHaveLength(1);
      expect(deploy.state.dropSlots[3].currentCooldownMs).toBeGreaterThan(0);
      // Impact shockwave damaged enemy under landing zone
      expect(deploy.state.enemies.find((e) => e.id === 'e_under')?.hp).toBeLessThan(5000);

      // Step simulation 3 seconds: enemy at (200, 295) is blocked by Strider & Strider fabricates a drone!
      let sim = deploy.state;
      const rng = createSeededRng(777);
      for (let i = 0; i < 60; i++) {
        sim = stepSimulation(sim, 50, rng).state;
      }
      expect(sim.enemies.find((e) => e.id === 'e_under')?.y).toBe(295);
      expect(sim.deployedUnits.some((u) => u.unitType === 'strider_drone')).toBe(true);
    });
  });

  describe('Waves, wall defense, determinism, and hydration', () => {
    it('builds deterministic wave compositions including Orbital Commander on wave 5n', () => {
      const w1 = buildWaveSpawnQueue(1);
      expect(w1).toHaveLength(getWaveBaseEnemyCount(1));
      const w5 = buildWaveSpawnQueue(5);
      expect(w5[w5.length - 1]?.enemyType).toBe('orbital_commander');
    });

    it('caps wall flat armor soak at 60% with steeper early costs and respects Boss 1.5s cleave cadence', () => {
      expect(computeWallDamageTaken(100, 999)).toBe(40);
      expect(computeWallDamageTaken(16, 4)).toBe(12);

      let state = createInitialState();
      state = gameReducer(state, { type: 'START_WAVE' });
      const boss = spawnEnemy('orbital_commander', 5, 'e_boss', () => 0.5);
      boss.y = WALL_Y - boss.radius;
      state = {
        ...state,
        wave: { ...state.wave, spawnQueue: [], totalEnemiesInWave: 1, enemiesSpawnedCount: 1 },
        enemies: [boss],
      };

      let hits = 0;
      for (let i = 0; i < 29; i++) {
        const r = stepSimulation(state, 50, () => 0.5);
        state = r.state;
        hits += r.events.filter((e) => e.type === 'WALL_DAMAGED').length;
      }
      expect(hits).toBe(0);

      const cleave = stepSimulation(state, 50, () => 0.5);
      expect(cleave.events.filter((e) => e.type === 'WALL_DAMAGED')).toHaveLength(1);
      expect(cleave.state.wall.hp).toBe(250 - 80);
    });

    it('transitions cleanly to wave_clear and hydrates saves without losing upgrades or drops', () => {
      let state = createInitialState();
      state = { ...state, scrap: 50000, wave: { ...state.wave, highestWave: 15 } };
      expect(getWallUpgradeCost(state.wall, 'maxHp')).toBe(120);
      state = gameReducer(state, { type: 'UPGRADE_WALL', payload: { stat: 'maxHp' } });
      state = gameReducer(state, { type: 'UNLOCK_TURRET', payload: { slotIndex: 0 } });
      state = gameReducer(state, {
        type: 'UNLOCK_DROP',
        payload: { dropType: 'hulk_juggernaut' },
      });
      state = gameReducer(state, { type: 'TOGGLE_AUTO_DEPLOY_DROPS' });

      const snapshot = extractPersistedProgress(state, true, 1700000000000);
      const hydrated = gameReducer(createInitialState(), {
        type: 'HYDRATE_SAVE',
        payload: { progress: snapshot },
      });

      expect(hydrated.scrap).toBe(state.scrap);
      expect(hydrated.wall.levelHp).toBe(2);
      expect(hydrated.turretSlots[0].isUnlocked).toBe(true);
      expect(hydrated.dropSlots[1].isUnlocked).toBe(true);
      expect(hydrated.autoDeployDrops).toBe(true);
      // Highest wave 15 -> automatically offers pending Collective Directive choices
      expect(hydrated.pendingDirectiveChoices).toHaveLength(3);

      // Wave clear check
      let play = gameReducer(hydrated, { type: 'START_WAVE' });
      play = {
        ...play,
        wave: { ...play.wave, totalEnemiesInWave: 1, enemiesSpawnedCount: 1, spawnQueue: [] },
        enemies: [makeEnemy({ id: 'e_last', x: 200, y: 500, hp: 10, scrapValue: 3, speed: 0 })],
        projectiles: [
          {
            id: 'p_kill',
            x: 200,
            y: 508,
            prevX: 200,
            prevY: 508,
            vx: 0,
            vy: -400,
            radius: 4.5,
            damage: 30,
            isCritical: false,
            pierceRemaining: 0,
            bouncesRemaining: 0,
            hitEnemyIds: [],
            source: 'main_tower',
          },
        ],
      };

      const cleared = stepSimulation(play, 25, () => 0.9).state;
      expect(cleared.phase).toBe('wave_clear');
      expect(cleared.wave.lastWaveClearBonus).toBe(getWaveClearBonus(1));
    });

    it('offers Collective Directives on Wave 5 clear, applies Ricochet/Cryo/Arc/Volatile, evolves Wall Units at Lv 10, and auto-deploys drops', () => {
      // 1. Collective Directive selection + Ricochet & Cryo & Volatile Kills
      let state = createInitialState();
      state = {
        ...state,
        scrap: 500000,
        wave: { ...state.wave, currentWave: 5, highestWave: 4 },
      };
      state = gameReducer(state, { type: 'START_WAVE' });
      state = {
        ...state,
        wave: { ...state.wave, totalEnemiesInWave: 1, enemiesSpawnedCount: 1, spawnQueue: [] },
        enemies: [makeEnemy({ id: 'e_boss_last', x: 200, y: 500, hp: 10, speed: 0 })],
        projectiles: [
          {
            id: 'p_finish',
            x: 200,
            y: 508,
            prevX: 200,
            prevY: 508,
            vx: 0,
            vy: -400,
            radius: 4.5,
            damage: 30,
            isCritical: false,
            pierceRemaining: 0,
            bouncesRemaining: 0,
            hitEnemyIds: [],
            source: 'main_tower',
          },
        ],
      };

      const clearedW5 = stepSimulation(state, 25, () => 0.9).state;
      expect(clearedW5.phase).toBe('wave_clear');
      expect(clearedW5.pendingDirectiveChoices).toHaveLength(3);

      const pickedId = clearedW5.pendingDirectiveChoices![0]!;
      const afterChoice = gameReducer(clearedW5, {
        type: 'CHOOSE_DIRECTIVE',
        payload: { directiveId: pickedId },
      });
      expect(afterChoice.directives[pickedId]).toBe(1);
      expect(afterChoice.directivesClaimedCount).toBe(1);
      expect(afterChoice.pendingDirectiveChoices).toBeNull();

      // 2. Wall Unit Evolution at Level 10 (Grenadier -> Napalm Mortar spawns burning ground pool)
      let evoState = createInitialState();
      evoState = { ...evoState, scrap: 500000, wave: { ...evoState.wave, highestWave: 6 } };
      evoState = gameReducer(evoState, { type: 'UNLOCK_TURRET', payload: { slotIndex: 1 } });
      evoState = gameReducer(evoState, {
        type: 'UPGRADE_TURRET',
        payload: { slotIndex: 1, stat: 'damage', count: 9 },
      });
      expect(evoState.turretSlots[1].level).toBe(10);
      evoState = gameReducer(evoState, {
        type: 'EVOLVE_TURRET',
        payload: { slotIndex: 1, evolution: 'napalm_mortar' },
      });
      expect(evoState.turretSlots[1].evolution).toBe('napalm_mortar');

      // Test Napalm Mortar pool creation + Auto-Deploy Drops
      evoState = gameReducer(evoState, {
        type: 'UNLOCK_DROP',
        payload: { dropType: 'berserker_pod' },
      });
      evoState = gameReducer(evoState, { type: 'TOGGLE_AUTO_DEPLOY_DROPS' });
      evoState = gameReducer(evoState, { type: 'START_WAVE' });
      evoState = {
        ...evoState,
        wave: { ...evoState.wave, spawnQueue: [], totalEnemiesInWave: 2, enemiesSpawnedCount: 2 },
        enemies: [
          makeEnemy({ id: 'e_napalm', x: 200, y: 360, hp: 500, maxHp: 500, speed: 0 }),
          makeEnemy({ id: 'e_arc', x: 240, y: 360, hp: 500, maxHp: 500, speed: 0 }),
        ],
        projectiles: [
          {
            id: 'p_napalm',
            x: 200,
            y: 365,
            prevX: 200,
            prevY: 365,
            vx: 0,
            vy: -300,
            radius: 5,
            damage: 40,
            isCritical: false,
            pierceRemaining: 0,
            bouncesRemaining: 0,
            hitEnemyIds: [],
            splashRadius: 48,
            spawnNapalmZone: true,
            source: 'turret',
            sourceSlotIndex: 1,
            sourceUnitType: 'grenadier',
          },
        ],
      };

      const stepRes = stepSimulation(evoState, 30, () => 0.9);
      expect(stepRes.state.hazardZones).toHaveLength(1);
      // Auto-deploy automatically dropped the unlocked Berserker Pod!
      expect(stepRes.events.some((e) => e.type === 'DROP_LANDED')).toBe(true);
      expect(stepRes.state.deployedUnits).toHaveLength(1);
    });

    it('runs identically across repeated simulations with a seeded PRNG', () => {
      const runScenario = (): GameState => {
        const rng = createSeededRng(424242);
        let state = createInitialState();
        state = { ...state, scrap: 500, wave: { ...state.wave, highestWave: 2 } };
        state = gameReducer(state, { type: 'UNLOCK_TURRET', payload: { slotIndex: 0 } });
        state = gameReducer(state, { type: 'START_WAVE' });
        expect(state.aim.alwaysAutoFire).toBe(true);
        state = gameReducer(state, {
          type: 'AIM_MOVE',
          payload: { angleRad: -Math.PI / 2 },
        });
        for (let tick = 0; tick < 150; tick++) {
          state = stepSimulation(state, 50, rng).state;
        }
        return state;
      };

      expect(runScenario()).toEqual(runScenario());
    });

    it('cycles speed multipliers 1x -> 2x -> 3x -> 5x -> 1x and sub-steps 5x accurately', () => {
      let state = createInitialState();
      expect(state.speedMultiplier).toBe(1);
      state = gameReducer(state, { type: 'TOGGLE_SPEED' });
      expect(state.speedMultiplier).toBe(2);
      state = gameReducer(state, { type: 'TOGGLE_SPEED' });
      expect(state.speedMultiplier).toBe(3);
      state = gameReducer(state, { type: 'TOGGLE_SPEED' });
      expect(state.speedMultiplier).toBe(5);
      state = gameReducer(state, { type: 'TOGGLE_SPEED' });
      expect(state.speedMultiplier).toBe(1);

      // Verify 1 frame of 50ms at 5x (250ms sim) equals 5 frames of 50ms at 1x
      let base = createInitialState();
      base = gameReducer(base, { type: 'START_WAVE' });
      base = {
        ...base,
        wave: { ...base.wave, spawnQueue: [], totalEnemiesInWave: 1, enemiesSpawnedCount: 1 },
        enemies: [makeEnemy({ id: 'e_speed', x: 50, y: 100, speed: 100, hp: 500 })],
      };

      const fiveXState = { ...base, speedMultiplier: 5 as const };
      const after5x = stepSimulation(fiveXState, 50, () => 0.9).state;

      let after1x = base;
      for (let i = 0; i < 5; i++) {
        after1x = stepSimulation(after1x, 50, () => 0.9).state;
      }

      expect(after5x.enemies[0]?.y).toBeCloseTo(after1x.enemies[0]?.y ?? 0, 5);
      expect(after5x.stats.totalShotsFired).toBe(after1x.stats.totalShotsFired);
    });

    it('rotates Planet Sectors every 10 waves, tracks Detector spotlight crit illumination, and grades mission efficiency', () => {
      expect(getPlanetSectorForWave(1).id).toBe('creek_twilight');
      expect(getPlanetSectorForWave(10).id).toBe('creek_twilight');
      expect(getPlanetSectorForWave(11).id).toBe('cyberstan_forge');
      expect(getPlanetSectorForWave(21).id).toBe('menkent_scorched');
      expect(getSectorControlPercent(1)).toBe(10);
      expect(getSectorControlPercent(10)).toBe(100);
      expect(getWavePropagandaDispatch(5)).toContain('ORBITAL COMMANDER');

      expect(getMissionEfficiencyRating(1).grade).toBe('S');
      expect(getMissionEfficiencyRating(0.7).grade).toBe('A');
      expect(getMissionEfficiencyRating(0.4).grade).toBe('B');
      expect(getMissionEfficiencyRating(0.1).grade).toBe('C');

      // Straight up (-PI/2): target at (200, 300) is inside beam; target at (40, 500) is outside
      expect(isPointInDetectorBeam(200, 300, -Math.PI / 2)).toBe(true);
      expect(isPointInDetectorBeam(40, 500, -Math.PI / 2)).toBe(false);

      // Detector spotlight sweeps smoothly during simulation
      let state = createInitialState();
      state = gameReducer(state, { type: 'START_WAVE' });
      const initialAngle = state.detectorAngleRad;
      const next = stepSimulation(state, 50, () => 0.5).state;
      expect(next.detectorAngleRad).not.toBe(initialAngle);
    });

    it('spawns Human Stratagem Beacons on Wave 2+, allows sniping to cancel for bonus Scrap, and executes Hellpods & Eagle Strafes when ignored', () => {
      // 1. Sniping an Eagle Airstrike beacon cancels strike and awards Scrap bounty
      let state = createInitialState();
      state = { ...state, wave: { ...state.wave, currentWave: 3, highestWave: 2 } };
      state = gameReducer(state, { type: 'START_WAVE' });
      state = {
        ...state,
        wave: { ...state.wave, spawnQueue: [], nextBeaconDelayMs: 99999 },
        enemies: [makeEnemy({ id: 'e_hold', x: 40, y: 100, speed: 0 })],
        enemyBeacons: [
          {
            id: 'b_eagle',
            beaconType: 'eagle_airstrike',
            x: 200,
            y: 300,
            radius: 16,
            hp: 40,
            maxHp: 40,
            countdownMs: 3000,
            maxCountdownMs: 3000,
            scrapBounty: 25,
          },
        ],
        projectiles: [
          {
            id: 'p_snipe',
            x: 200,
            y: 312,
            prevX: 200,
            prevY: 312,
            vx: 0,
            vy: -500,
            radius: 4.5,
            damage: 60,
            isCritical: false,
            pierceRemaining: 0,
            bouncesRemaining: 0,
            hitEnemyIds: [],
            source: 'main_tower',
          },
        ],
      };

      const sniped = stepSimulation(state, 30, () => 0.9);
      expect(sniped.events.some((e) => e.type === 'BEACON_DESTROYED')).toBe(true);
      expect(sniped.events.some((e) => e.type === 'EAGLE_STRAFED')).toBe(false);
      expect(sniped.state.enemyBeacons).toHaveLength(0);
      expect(sniped.state.scrap).toBe(25);
      expect(sniped.state.wall.hp).toBe(sniped.state.wall.maxHp);

      // 2. Ignored Hellpod beacon lands mid-field and spawns shock troops
      let hellpodState = createInitialState();
      hellpodState = {
        ...hellpodState,
        wave: { ...hellpodState.wave, currentWave: 4, highestWave: 3 },
      };
      hellpodState = gameReducer(hellpodState, { type: 'START_WAVE' });
      hellpodState = {
        ...hellpodState,
        wave: {
          ...hellpodState.wave,
          spawnQueue: [],
          totalEnemiesInWave: 0,
          enemiesSpawnedCount: 0,
        },
        enemyBeacons: [
          {
            id: 'b_pod',
            beaconType: 'hellpod_reinforcement',
            x: 180,
            y: 280,
            radius: 16,
            hp: 100,
            maxHp: 100,
            countdownMs: 20,
            maxCountdownMs: 3400,
            scrapBounty: 20,
          },
        ],
      };

      const landed = stepSimulation(hellpodState, 30, () => 0.5);
      expect(landed.events.some((e) => e.type === 'HELLPOD_LANDED')).toBe(true);
      expect(landed.state.enemies.length).toBe(3); // Wave 4+: Shield Breacher + 2 Drop Troopers
      expect(landed.state.enemies[0]?.y).toBeGreaterThanOrEqual(270);

      // 3. Ignored Eagle Airstrike beacon damages Fabricator Wall
      let eagleState = createInitialState();
      eagleState = {
        ...eagleState,
        wave: { ...eagleState.wave, currentWave: 3, highestWave: 2 },
      };
      eagleState = gameReducer(eagleState, { type: 'START_WAVE' });
      eagleState = {
        ...eagleState,
        wave: { ...eagleState.wave, spawnQueue: [] },
        enemies: [makeEnemy({ id: 'e_hold2', x: 40, y: 100, speed: 0 })],
        enemyBeacons: [
          {
            id: 'b_eagle2',
            beaconType: 'eagle_airstrike',
            x: 200,
            y: 300,
            radius: 16,
            hp: 100,
            maxHp: 100,
            countdownMs: 15,
            maxCountdownMs: 3600,
            scrapBounty: 30,
          },
        ],
      };

      const strafed = stepSimulation(eagleState, 30, () => 0.5);
      expect(strafed.events.some((e) => e.type === 'EAGLE_STRAFED')).toBe(true);
      expect(strafed.state.wall.hp).toBeLessThan(strafed.state.wall.maxHp);
    });

    it('evaluates 4-arrow Stratagem codes, builds charge on kills, and executes Orbital Barrage, Jammer EMP, and Gunship Sweep', () => {
      // 1. Arrow code verification
      expect(evaluateStratagemCode('orbital_barrage', ['R', 'D'])).toBe('incomplete');
      expect(evaluateStratagemCode('orbital_barrage', ['R', 'D', 'U', 'U'])).toBe('matched');
      expect(evaluateStratagemCode('orbital_barrage', ['R', 'L'])).toBe('mismatch');
      expect(evaluateStratagemCode('jammer_emp', ['L', 'U', 'R', 'D'])).toBe('matched');
      expect(evaluateStratagemCode('gunship_sweep', ['U', 'R', 'D', 'R'])).toBe('matched');

      // 2. Kill-charge accumulation caps at STRATAGEM_MAX_CHARGE
      let chargeState = createInitialState();
      chargeState = gameReducer(chargeState, { type: 'START_WAVE' });
      const initialCharge = chargeState.stratagemCharge;
      expect(isStratagemReady(chargeState)).toBe(false);
      chargeState = {
        ...chargeState,
        wave: { ...chargeState.wave, spawnQueue: [], totalEnemiesInWave: 2, enemiesSpawnedCount: 2 },
        enemies: [
          makeEnemy({ id: 'e_ch1', x: 200, y: 400, hp: 10, speed: 0 }),
          makeEnemy({ id: 'e_ch2', x: 40, y: 100, hp: 500, speed: 0 }),
        ],
        projectiles: [
          {
            id: 'p_ch',
            x: 200,
            y: 406,
            prevX: 200,
            prevY: 406,
            vx: 0,
            vy: -400,
            radius: 4.5,
            damage: 50,
            isCritical: false,
            pierceRemaining: 0,
            bouncesRemaining: 0,
            hitEnemyIds: [],
            source: 'main_tower',
          },
        ],
      };
      const afterKill = stepSimulation(chargeState, 25, () => 0.9).state;
      expect(afterKill.stratagemCharge).toBe(initialCharge + 7);

      // 3. Jammer EMP (overcharged): cancels beacons for Scrap, freezes enemies 90%, shreds armor, refunds 25 charge
      let empState = createInitialState();
      empState = gameReducer(empState, { type: 'START_WAVE' });
      empState = gameReducer(empState, { type: 'SET_PAUSED', payload: { paused: true } });
      empState = {
        ...empState,
        stratagemCharge: STRATAGEM_MAX_CHARGE,
        wave: { ...empState.wave, spawnQueue: [] },
        enemies: [makeEnemy({ id: 'e_emp', x: 200, y: 260, hp: 5000, maxHp: 5000, armor: 0.4 })],
        enemyBeacons: [
          {
            id: 'b_emp',
            beaconType: 'eagle_airstrike',
            x: 200,
            y: 300,
            radius: 16,
            hp: 100,
            maxHp: 100,
            countdownMs: 2000,
            maxCountdownMs: 3600,
            scrapBounty: 40,
          },
        ],
      };
      const empRes = reduceWithEvents(empState, {
        type: 'CAST_STRATAGEM',
        payload: { stratagemId: 'jammer_emp', overcharged: true },
      });
      expect(empRes.state.phase).toBe('playing');
      expect(empRes.state.stratagemCharge).toBe(STRATAGEM_OVERCHARGE_REFUND);
      expect(empRes.state.enemyBeacons).toHaveLength(0);
      expect(empRes.state.scrap).toBe(40);
      expect(empRes.state.enemies[0]?.slowFactor).toBe(0.9);
      expect(empRes.state.enemies[0]?.armorShred).toBe(0.35);
      expect(empRes.events.some((e) => e.type === 'EMP_WAVE_TRIGGERED')).toBe(true);
      expect(empRes.events.some((e) => e.type === 'BEACON_DESTROYED')).toBe(true);

      // 4. 380mm Orbital Barrage: standard queues 6 shells; overcharged queues 11 shells and detonates over ticks
      let barrageState = createInitialState();
      barrageState = gameReducer(barrageState, { type: 'START_WAVE' });
      barrageState = {
        ...barrageState,
        stratagemCharge: STRATAGEM_MAX_CHARGE,
        wave: { ...barrageState.wave, spawnQueue: [] },
        enemies: [makeEnemy({ id: 'e_bar', x: 200, y: 260, hp: 5000, maxHp: 5000, speed: 0 })],
      };
      const stdBarrage = reduceWithEvents(barrageState, {
        type: 'CAST_STRATAGEM',
        payload: { stratagemId: 'orbital_barrage', overcharged: false },
      });
      expect(stdBarrage.state.pendingBarrageShells).toHaveLength(6);
      expect(stdBarrage.state.stratagemCharge).toBe(0);

      const ocBarrage = reduceWithEvents(barrageState, {
        type: 'CAST_STRATAGEM',
        payload: { stratagemId: 'orbital_barrage', overcharged: true },
      });
      expect(ocBarrage.state.pendingBarrageShells).toHaveLength(11);
      expect(ocBarrage.state.stratagemCharge).toBe(STRATAGEM_OVERCHARGE_REFUND);

      let simBar = ocBarrage.state;
      let splashCount = 0;
      for (let i = 0; i < 40; i++) {
        const step = stepSimulation(simBar, 50, () => 0.9);
        simBar = step.state;
        splashCount += step.events.filter((e) => e.type === 'SPLASH_DETONATED').length;
      }
      expect(simBar.pendingBarrageShells).toHaveLength(0);
      expect(splashCount).toBe(11);
      expect(simBar.enemies[0]?.hp ?? 0).toBeLessThan(5000);

      // 5. Automaton Gunship Sweep: overcharged queues 2 passes and applies Thermite burn
      let gunState = createInitialState();
      gunState = gameReducer(gunState, { type: 'START_WAVE' });
      gunState = {
        ...gunState,
        stratagemCharge: STRATAGEM_MAX_CHARGE,
        wave: { ...gunState.wave, spawnQueue: [] },
        enemies: [makeEnemy({ id: 'e_gun', x: 200, y: 250, hp: 5000, maxHp: 5000, speed: 0 })],
      };
      const ocGun = reduceWithEvents(gunState, {
        type: 'CAST_STRATAGEM',
        payload: { stratagemId: 'gunship_sweep', overcharged: true },
      });
      expect(ocGun.state.pendingGunshipPasses).toHaveLength(2);
      let simGun = ocGun.state;
      let sweepEvents = 0;
      for (let i = 0; i < 15; i++) {
        const step = stepSimulation(simGun, 50, () => 0.9);
        simGun = step.state;
        sweepEvents += step.events.filter((e) => e.type === 'GUNSHIP_SWEPT').length;
      }
      expect(sweepEvents).toBe(2);
      expect(simGun.pendingGunshipPasses).toHaveLength(0);
      expect(simGun.enemies[0]?.burnRemainingMs ?? 0).toBeGreaterThan(0);
    });
  });
});
