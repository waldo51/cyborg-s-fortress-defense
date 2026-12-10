import { describe, expect, it } from 'vitest';
import {
  AIM_MAX_RAD,
  AIM_MIN_RAD,
  buildWaveSpawnQueue,
  getWaveBaseEnemyCount,
  getWaveClearBonus,
  MAIN_TOWER_CONFIG,
  MULTI_SHOT_TIERS,
  TURRET_ARCHETYPES,
  WALL_Y,
} from './config';
import { createInitialState, gameReducer, reduceWithEvents } from './reducer';
import {
  clampAimAngle,
  computeWallDamageTaken,
  extractPersistedProgress,
  getMainTowerUpgradeCost,
  getTurretUpgradeCost,
  getWallUpgradeCost,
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
    scrapValue: 2,
    armor: 0,
    attackIntervalMs: 1000,
    attackCooldownMs: 1000,
    ...overrides,
  };
}

describe('Automaton Wall Defense Pure Engine', () => {
  describe('Aim clamping bounds [-170 deg, -10 deg]', () => {
    it('clamps angles strictly within upper hemisphere bounds', () => {
      const mid = -Math.PI / 2;
      expect(clampAimAngle(mid)).toBeCloseTo(mid, 6);

      // Too far left (-179 deg -> -170 deg)
      expect(clampAimAngle((-179 * Math.PI) / 180)).toBeCloseTo(AIM_MIN_RAD, 6);

      // Too far right (-2 deg -> -10 deg)
      expect(clampAimAngle((-2 * Math.PI) / 180)).toBeCloseTo(AIM_MAX_RAD, 6);

      // Lower-right hemisphere (+30 deg) snaps to -10 deg
      expect(clampAimAngle((30 * Math.PI) / 180)).toBeCloseTo(AIM_MAX_RAD, 6);

      // Lower-left hemisphere (+150 deg) snaps to -170 deg
      expect(clampAimAngle((150 * Math.PI) / 180)).toBeCloseTo(AIM_MIN_RAD, 6);
    });

    it('clamps aim angles through AIM_START and AIM_MOVE actions', () => {
      let state = createInitialState();
      state = gameReducer(state, {
        type: 'AIM_START',
        payload: { angleRad: 0.2 },
      });
      expect(state.aim.isAiming).toBe(true);
      expect(state.aim.aimAngleRad).toBeCloseTo(AIM_MAX_RAD, 6);

      state = gameReducer(state, {
        type: 'AIM_MOVE',
        payload: { angleRad: -Math.PI },
      });
      expect(state.aim.aimAngleRad).toBeCloseTo(AIM_MIN_RAD, 6);

      state = gameReducer(state, { type: 'AIM_END' });
      expect(state.aim.isAiming).toBe(false);
    });
  });

  describe('Main tower firing rate, crits, multi-shot, and pierce', () => {
    it('strictly obeys cooldownMs when firing', () => {
      let state = createInitialState();
      state = gameReducer(state, { type: 'START_WAVE' });
      state = gameReducer(state, {
        type: 'AIM_START',
        payload: { angleRad: -Math.PI / 2 },
      });
      // Prevent spawning from interfering
      state = { ...state, wave: { ...state.wave, spawnQueue: [], nextSpawnDelayMs: 99999 } };
      state.enemies = [makeEnemy({ id: 'e_dummy', y: 100, speed: 0 })];

      const rng = () => 0.99; // No crits

      // First tick fires immediately (currentCooldownMs === 0)
      let res = stepSimulation(state, 16, rng);
      state = res.state;
      expect(res.events.filter((e) => e.type === 'PROJECTILE_FIRED')).toHaveLength(1);
      expect(state.mainTower.currentCooldownMs).toBe(MAIN_TOWER_CONFIG.baseCooldownMs);

      // Next 350ms (7 steps of 50ms): should not fire again
      let firedDuringCooldown = 0;
      for (let i = 0; i < 7; i++) {
        res = stepSimulation(state, 50, rng);
        state = res.state;
        firedDuringCooldown += res.events.filter((e) => e.type === 'PROJECTILE_FIRED').length;
      }
      expect(firedDuringCooldown).toBe(0);
      expect(state.mainTower.currentCooldownMs).toBe(50);

      // Next 50ms completes the 400ms cooldown and fires 2nd shot
      res = stepSimulation(state, 50, rng);
      expect(res.events.filter((e) => e.type === 'PROJECTILE_FIRED')).toHaveLength(1);
    });

    it('progresses through all 5 discrete Multi-Shot / Pierce tiers and prevents pierce double-hit', () => {
      let state = createInitialState();
      state = { ...state, scrap: 5000 };

      for (let tierIdx = 0; tierIdx < MULTI_SHOT_TIERS.length; tierIdx++) {
        const expected = MULTI_SHOT_TIERS[tierIdx]!;
        expect(getMainTowerUpgradeCost(state.mainTower, 'multiShot')).toBe(expected.cost);
        state = gameReducer(state, {
          type: 'UPGRADE_MAIN_TOWER',
          payload: { stat: 'multiShot' },
        });
        expect(state.mainTower.projectileCount).toBe(expected.projectileCount);
        expect(state.mainTower.pierceCount).toBe(expected.pierceCount);
      }

      // Maxed out
      expect(getMainTowerUpgradeCost(state.mainTower, 'multiShot')).toBeNull();

      // Verify piercing bolt hits enemy 1 once, continues to enemy 2, and does not re-hit enemy 1
      let simState = createInitialState();
      simState = gameReducer(simState, { type: 'START_WAVE' });
      simState = {
        ...simState,
        wave: { ...simState.wave, spawnQueue: [], totalEnemiesInWave: 2, enemiesSpawnedCount: 2 },
        enemies: [
          makeEnemy({ id: 'e_front', x: 200, y: 500, hp: 100, maxHp: 100, speed: 0 }),
          makeEnemy({ id: 'e_back', x: 200, y: 460, hp: 100, maxHp: 100, speed: 0 }),
        ],
        projectiles: [
          {
            id: 'p_pierce',
            x: 200,
            y: 515,
            vx: 0,
            vy: -500,
            radius: 4,
            damage: 25,
            isCritical: false,
            pierceRemaining: 1,
            hitEnemyIds: [],
            source: 'main_tower',
          },
        ],
      };

      const hitsByEnemy: Record<string, number> = {};
      for (let i = 0; i < 12; i++) {
        const { state: next, events } = stepSimulation(simState, 16, () => 0.9);
        simState = next;
        for (const ev of events) {
          if (ev.type === 'ENEMY_HIT') {
            hitsByEnemy[ev.enemyId] = (hitsByEnemy[ev.enemyId] ?? 0) + 1;
          }
        }
      }

      expect(hitsByEnemy['e_front']).toBe(1);
      expect(hitsByEnemy['e_back']).toBe(1);
      expect(simState.enemies.find((e) => e.id === 'e_front')?.hp).toBe(75);
      expect(simState.enemies.find((e) => e.id === 'e_back')?.hp).toBe(75);
    });
  });

  describe('Autonomous Automaton Units: targeting, rotation, upgrades & AoE splash', () => {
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

    it('rotates turrets smoothly at 360 deg/s before firing', () => {
      let state = createInitialState();
      state = { ...state, scrap: 500 };
      state = gameReducer(state, { type: 'UNLOCK_TURRET', payload: { slotIndex: 1 } });
      state = gameReducer(state, { type: 'START_WAVE' });
      // Target directly to the right of slot 1 (135, 620) -> angle ~ -15 deg, starting from -90 deg
      const targetEnemy = makeEnemy({ id: 'e_right', x: 280, y: 580, speed: 0, hp: 200 });
      state = {
        ...state,
        wave: { ...state.wave, spawnQueue: [], totalEnemiesInWave: 1, enemiesSpawnedCount: 1 },
        enemies: [targetEnemy],
      };

      // After 50ms at 360 deg/s, max rotation is 18 degrees (0.314 rad), not yet within aim cone (~75 deg away)
      const step1 = stepSimulation(state, 50, () => 0.5);
      expect(step1.events.filter((e) => e.type === 'PROJECTILE_FIRED')).toHaveLength(0);
      expect(step1.state.turretSlots[1].angleRad).toBeGreaterThan(-Math.PI / 2);
      expect(step1.state.turretSlots[1].angleRad).toBeLessThan(
        Math.atan2(targetEnemy.y - WALL_Y, targetEnemy.x - 135),
      );

      // Advance 250ms more -> turret completes turn and fires
      let cur = step1.state;
      let fired = 0;
      for (let i = 0; i < 5; i++) {
        const res = stepSimulation(cur, 50, () => 0.5);
        cur = res.state;
        fired += res.events.filter((e) => e.type === 'PROJECTILE_FIRED').length;
      }
      expect(fired).toBeGreaterThanOrEqual(1);
    });

    it('applies Grenadier Bot AoE splash cleanly across all enemies within 48px and spares out-of-range targets', () => {
      let state = createInitialState();
      state = gameReducer(state, { type: 'START_WAVE' });
      state = {
        ...state,
        wave: { ...state.wave, spawnQueue: [], totalEnemiesInWave: 4, enemiesSpawnedCount: 4 },
        enemies: [
          makeEnemy({ id: 'e_center', x: 150, y: 450, hp: 100, maxHp: 100, speed: 0 }),
          makeEnemy({ id: 'e_near_1', x: 185, y: 450, hp: 100, maxHp: 100, speed: 0 }), // 35px away
          makeEnemy({ id: 'e_near_2', x: 150, y: 410, hp: 100, maxHp: 100, speed: 0 }), // 40px away
          makeEnemy({ id: 'e_far', x: 250, y: 450, hp: 100, maxHp: 100, speed: 0 }), // 100px away
        ],
        projectiles: [
          {
            id: 'p_grenade',
            x: 150,
            y: 460,
            vx: 0,
            vy: -380,
            radius: 5,
            damage: 20,
            isCritical: false,
            pierceRemaining: 0,
            hitEnemyIds: [],
            splashRadius: 48,
            source: 'turret',
            sourceSlotIndex: 0,
            sourceUnitType: 'grenadier',
          },
        ],
      };

      const res = stepSimulation(state, 30, () => 0.5);
      const hitIds = res.events
        .filter((e) => e.type === 'ENEMY_HIT')
        .map((e) => e.enemyId);

      expect(res.events.some((e) => e.type === 'SPLASH_DETONATED')).toBe(true);
      expect(hitIds).toContain('e_center');
      expect(hitIds).toContain('e_near_1');
      expect(hitIds).toContain('e_near_2');
      expect(hitIds).not.toContain('e_far');
      expect(res.state.enemies.find((e) => e.id === 'e_far')?.hp).toBe(100);
      expect(res.state.projectiles).toHaveLength(0);
    });

    it('supports independent turret stat upgrades and scales Grenadier splash radius', () => {
      let state = createInitialState();
      state = { ...state, scrap: 1000 };
      state = gameReducer(state, { type: 'UNLOCK_TURRET', payload: { slotIndex: 0 } });
      expect(state.turretSlots[0].isUnlocked).toBe(true);
      expect(state.turretSlots[0].splashRadius).toBe(48);

      const dmgCost = getTurretUpgradeCost(state.turretSlots[0], 'damage');
      expect(dmgCost).toBe(25);
      state = gameReducer(state, {
        type: 'UPGRADE_TURRET',
        payload: { slotIndex: 0, stat: 'damage' },
      });
      expect(state.turretSlots[0].damageLevel).toBe(2);
      expect(state.turretSlots[0].fireRateLevel).toBe(1);
      expect(state.turretSlots[0].rangeLevel).toBe(1);
      expect(state.turretSlots[0].splashRadius).toBe(52);
      expect(state.turretSlots[0].damage).toBe(
        TURRET_ARCHETYPES[0].baseDamage + TURRET_ARCHETYPES[0].damagePerLevel,
      );

      state = gameReducer(state, {
        type: 'UPGRADE_TURRET',
        payload: { slotIndex: 0, stat: 'fireRate' },
      });
      expect(state.turretSlots[0].fireRateLevel).toBe(2);

      state = gameReducer(state, {
        type: 'UPGRADE_TURRET',
        payload: { slotIndex: 0, stat: 'range' },
      });
      expect(state.turretSlots[0].rangeLevel).toBe(2);
      expect(state.turretSlots[0].level).toBe(4);
    });
  });

  describe('Waves, wall defense, defeat consolation, and determinism', () => {
    it('builds deterministic wave compositions including Orbital Commander on wave 5n', () => {
      const w1 = buildWaveSpawnQueue(1);
      expect(w1).toHaveLength(getWaveBaseEnemyCount(1));
      expect(w1.every((item) => item.enemyType === 'drop_trooper')).toBe(true);

      const w2 = buildWaveSpawnQueue(2);
      expect(w2.some((i) => i.enemyType === 'shield_breacher')).toBe(true);
      expect(w2.some((i) => i.enemyType === 'exo_walker')).toBe(false);

      const w4 = buildWaveSpawnQueue(4);
      expect(w4.some((i) => i.enemyType === 'exo_walker')).toBe(true);
      expect(w4.some((i) => i.enemyType === 'orbital_commander')).toBe(false);

      const w5 = buildWaveSpawnQueue(5);
      expect(w5).toHaveLength(getWaveBaseEnemyCount(5) + 1);
      expect(w5[w5.length - 1]?.enemyType).toBe('orbital_commander');
    });

    it('caps wall flat armor soak at 70% of incoming hit and respects Boss 1.5s attack cadence', () => {
      // Armor 20 against damage 10 -> max 70% soak (7) -> 3 dmg taken
      expect(computeWallDamageTaken(10, 20)).toBe(3);
      // Armor 4 against damage 16 -> full 4 soaked -> 12 dmg taken
      expect(computeWallDamageTaken(16, 4)).toBe(12);
      // Minimum 1 damage
      expect(computeWallDamageTaken(1, 50)).toBe(1);

      let state = createInitialState();
      state = gameReducer(state, { type: 'START_WAVE' });
      const boss = spawnEnemy('orbital_commander', 5, 'e_boss', () => 0.5);
      boss.y = WALL_Y - boss.radius;
      state = {
        ...state,
        wave: { ...state.wave, spawnQueue: [], totalEnemiesInWave: 1, enemiesSpawnedCount: 1 },
        enemies: [boss],
      };

      // Advance 1450ms -> boss has not attacked yet (1500ms interval)
      let hits = 0;
      for (let i = 0; i < 29; i++) {
        const r = stepSimulation(state, 50, () => 0.5);
        state = r.state;
        hits += r.events.filter((e) => e.type === 'WALL_DAMAGED').length;
      }
      expect(hits).toBe(0);

      // Next 50ms -> reaches 1500ms and boss cleaves for 80 dmg
      const cleave = stepSimulation(state, 50, () => 0.5);
      expect(cleave.events.filter((e) => e.type === 'WALL_DAMAGED')).toHaveLength(1);
      expect(cleave.state.wall.hp).toBe(250 - 80);
    });

    it('awards 25% kill-ratio consolation scrap on defeat and preserves scrap on RETRY_WAVE', () => {
      let state = createInitialState();
      state = gameReducer(state, { type: 'START_WAVE' });
      const total = state.wave.totalEnemiesInWave;
      const halfKilled = Math.floor(total / 2);

      state = {
        ...state,
        scrap: 40,
        wall: { ...state.wall, hp: 5 },
        wave: {
          ...state.wave,
          enemiesKilledThisWave: halfKilled,
          spawnQueue: [],
        },
        enemies: [
          makeEnemy({
            id: 'e_killer',
            y: WALL_Y - 10,
            damage: 20,
            attackCooldownMs: 10,
          }),
        ],
      };

      const res = stepSimulation(state, 20, () => 0.5);
      expect(res.state.phase).toBe('defeat');
      const expectedConsolation = Math.floor(
        getWaveClearBonus(1) * (halfKilled / total) * 0.25,
      );
      expect(res.state.scrap).toBe(40 + expectedConsolation);
      expect(res.events).toContainEqual({
        type: 'WAVE_FAILED',
        wave: 1,
        consolationScrap: expectedConsolation,
      });

      const retried = gameReducer(res.state, { type: 'RETRY_WAVE' });
      expect(retried.phase).toBe('playing');
      expect(retried.wall.hp).toBe(retried.wall.maxHp);
      expect(retried.scrap).toBe(40 + expectedConsolation);
      expect(retried.wave.currentWave).toBe(1);
    });

    it('transitions to wave_clear with bonus scrap and advances cleanly', () => {
      let state = createInitialState();
      state = gameReducer(state, { type: 'START_WAVE' });
      state = {
        ...state,
        wave: {
          ...state.wave,
          totalEnemiesInWave: 1,
          enemiesSpawnedCount: 1,
          spawnQueue: [],
        },
        enemies: [makeEnemy({ id: 'e_last', x: 200, y: 500, hp: 10, scrapValue: 3, speed: 0 })],
        projectiles: [
          {
            id: 'p_kill',
            x: 200,
            y: 505,
            vx: 0,
            vy: -400,
            radius: 4,
            damage: 30,
            isCritical: false,
            pierceRemaining: 0,
            hitEnemyIds: [],
            source: 'main_tower',
          },
        ],
      };

      const res = stepSimulation(state, 20, () => 0.9);
      expect(res.state.phase).toBe('wave_clear');
      expect(res.state.scrap).toBe(3 + getWaveClearBonus(1));
      expect(res.state.wave.highestWave).toBe(1);

      const nextWave = gameReducer(res.state, { type: 'ADVANCE_WAVE' });
      expect(nextWave.phase).toBe('playing');
      expect(nextWave.wave.currentWave).toBe(2);
    });

    it('runs identically across repeated simulations with a seeded PRNG', () => {
      const runScenario = (): GameState => {
        const rng = createSeededRng(424242);
        let state = createInitialState();
        state = { ...state, scrap: 500 };
        state = gameReducer(state, { type: 'UNLOCK_TURRET', payload: { slotIndex: 0 } });
        state = gameReducer(state, { type: 'START_WAVE' });
        state = gameReducer(state, { type: 'TOGGLE_AUTO_FIRE' });
        state = gameReducer(state, {
          type: 'AIM_MOVE',
          payload: { angleRad: -Math.PI / 2 },
        });

        for (let tick = 0; tick < 200; tick++) {
          state = stepSimulation(state, 50, rng).state;
        }
        return state;
      };

      const runA = runScenario();
      const runB = runScenario();
      expect(runA).toEqual(runB);
      expect(runA.nextEntityId).toBeGreaterThan(1);
    });

    it('hydrates and resets persisted saves without losing upgrade levels', () => {
      let state = createInitialState();
      state = { ...state, scrap: 600 };
      const up = reduceWithEvents(state, {
        type: 'UPGRADE_WALL',
        payload: { stat: 'maxHp' },
      });
      expect(up.events[0]?.type).toBe('UPGRADE_PURCHASED');
      expect(getWallUpgradeCost(state.wall, 'maxHp')).toBe(25);
      state = up.state;
      state = gameReducer(state, { type: 'UNLOCK_TURRET', payload: { slotIndex: 0 } });
      state = gameReducer(state, {
        type: 'UPGRADE_TURRET',
        payload: { slotIndex: 0, stat: 'range' },
      });
      state = gameReducer(state, { type: 'TOGGLE_AUTO_FIRE' });

      const snapshot = extractPersistedProgress(state, true, 1700000000000);
      const hydrated = gameReducer(createInitialState(), {
        type: 'HYDRATE_SAVE',
        payload: { progress: snapshot },
      });

      expect(hydrated.scrap).toBe(state.scrap);
      expect(hydrated.wall.maxHp).toBe(state.wall.maxHp);
      expect(hydrated.turretSlots[0].isUnlocked).toBe(true);
      expect(hydrated.turretSlots[0].rangeLevel).toBe(2);
      expect(hydrated.aim.alwaysAutoFire).toBe(true);

      const reset = gameReducer(hydrated, { type: 'RESET_SAVE' });
      expect(reset.scrap).toBe(0);
      expect(reset.wall.levelHp).toBe(1);
    });

    it('handles pause/resume, 2x speed, wall regeneration, turret priority updates, and insufficient scrap guards', () => {
      let state = createInitialState();

      // Insufficient scrap guards should be no-ops
      expect(
        gameReducer(state, { type: 'UPGRADE_MAIN_TOWER', payload: { stat: 'damage' } }),
      ).toBe(state);
      expect(gameReducer(state, { type: 'UNLOCK_TURRET', payload: { slotIndex: 0 } })).toBe(
        state,
      );
      expect(
        gameReducer(state, {
          type: 'UPGRADE_TURRET',
          payload: { slotIndex: 0, stat: 'damage' },
        }),
      ).toBe(state);
      expect(
        gameReducer(state, { type: 'UPGRADE_WALL', payload: { stat: 'regen' } }),
      ).toBe(state);

      // Buy wall regen + unlock turret + change priority
      state = { ...state, scrap: 500 };
      state = gameReducer(state, { type: 'UPGRADE_WALL', payload: { stat: 'regen' } });
      expect(state.wall.hpRegenPerSec).toBe(1.5);

      state = gameReducer(state, { type: 'UNLOCK_TURRET', payload: { slotIndex: 0 } });
      state = gameReducer(state, {
        type: 'SET_TURRET_PRIORITY',
        payload: { slotIndex: 0, priority: 'highest_hp' },
      });
      expect(state.turretSlots[0].targetingPriority).toBe('highest_hp');

      // Start wave, toggle 2x speed, verify wall regenerates at 2x rate
      state = gameReducer(state, { type: 'START_WAVE' });
      state = gameReducer(state, { type: 'TOGGLE_SPEED' });
      expect(state.speedMultiplier).toBe(2);

      state = {
        ...state,
        wall: { ...state.wall, hp: 100 },
        wave: { ...state.wave, spawnQueue: [], nextSpawnDelayMs: 99999 },
        enemies: [makeEnemy({ id: 'e_hold', y: 50, speed: 0 })],
      };
      // 50ms raw * 2x = 100ms sim = 0.1s -> +0.15 HP regen
      const regened = stepSimulation(state, 50, () => 0.5).state;
      expect(regened.wall.hp).toBeCloseTo(100.15, 5);

      // Pause freezes simulation; resume restores playing
      const paused = gameReducer(regened, {
        type: 'SET_PAUSED',
        payload: { paused: true },
      });
      expect(paused.phase).toBe('paused');
      expect(stepSimulation(paused, 50, () => 0.5).state).toBe(paused);

      const resumed = gameReducer(paused, {
        type: 'SET_PAUSED',
        payload: { paused: false },
      });
      expect(resumed.phase).toBe('playing');
    });
  });
});
