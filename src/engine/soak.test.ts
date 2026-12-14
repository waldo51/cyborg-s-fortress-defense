import { describe, expect, it } from 'vitest';
import { createInitialState, gameReducer } from './reducer';
import { stepSimulation } from './tick';
import type { GameState } from './types';

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function assertStateInvariants(state: GameState): void {
  expect(Number.isFinite(state.scrap)).toBe(true);
  expect(state.scrap).toBeGreaterThanOrEqual(0);
  expect(Number.isFinite(state.wall.hp)).toBe(true);
  expect(state.wall.hp).toBeGreaterThanOrEqual(0);
  expect(state.wall.hp).toBeLessThanOrEqual(state.wall.maxHp + 1e-6);
  expect(Number.isFinite(state.aim.aimAngleRad)).toBe(true);
  expect(state.hazardZones.length).toBeLessThanOrEqual(6);
  expect(state.enemyBeacons.length).toBeLessThanOrEqual(2);
  expect(Number.isFinite(state.stratagemCharge)).toBe(true);
  expect(state.stratagemCharge).toBeGreaterThanOrEqual(0);
  expect(state.stratagemCharge).toBeLessThanOrEqual(100);

  for (const b of state.enemyBeacons) {
    expect(Number.isFinite(b.x)).toBe(true);
    expect(Number.isFinite(b.y)).toBe(true);
    expect(b.hp).toBeGreaterThan(0);
  }

  for (const e of state.enemies) {
    expect(Number.isFinite(e.x)).toBe(true);
    expect(Number.isFinite(e.y)).toBe(true);
    expect(Number.isFinite(e.hp)).toBe(true);
    expect(e.hp).toBeGreaterThan(0);
  }
  for (const p of state.projectiles) {
    expect(Number.isFinite(p.x)).toBe(true);
    expect(Number.isFinite(p.y)).toBe(true);
    expect(Number.isFinite(p.vx)).toBe(true);
    expect(Number.isFinite(p.vy)).toBe(true);
  }
  for (const u of state.deployedUnits) {
    expect(Number.isFinite(u.x)).toBe(true);
    expect(Number.isFinite(u.y)).toBe(true);
    expect(Number.isFinite(u.hp)).toBe(true);
    expect(u.hp).toBeGreaterThan(0);
  }
}

describe('Headless Multi-Wave Soak & Invariant Suite', () => {
  it('maintains strict numerical & entity-cap invariants across 500 ticks at 1x and 5x speed', () => {
    const runSoak = (speed: 1 | 5, seed: number): GameState => {
      const rng = createSeededRng(seed);
      let state = createInitialState();
      state = {
        ...state,
        scrap: 5_000_000,
        speedMultiplier: speed,
        wave: { ...state.wave, currentWave: 15, highestWave: 35 },
        directives: {
          ricochet: 2,
          cryo: 2,
          chain_arc: 3,
          thermite: 2,
          volatile_kills: 2,
          salvage_overclock: 2,
        },
        directivesClaimedCount: 7,
      };

      // Unlock and level turrets + evolutions + drops + Auto-Deploy
      state = gameReducer(state, { type: 'UNLOCK_TURRET', payload: { slotIndex: 0 } });
      state = gameReducer(state, { type: 'UNLOCK_TURRET', payload: { slotIndex: 1 } });
      state = gameReducer(state, { type: 'UNLOCK_TURRET', payload: { slotIndex: 2 } });
      state = gameReducer(state, {
        type: 'UPGRADE_TURRET',
        payload: { slotIndex: 1, stat: 'damage', count: 10 },
      });
      state = gameReducer(state, {
        type: 'EVOLVE_TURRET',
        payload: { slotIndex: 1, evolution: 'napalm_mortar' },
      });
      state = gameReducer(state, {
        type: 'UPGRADE_MAIN_TOWER',
        payload: { stat: 'fireRate', count: 40 },
      });
      state = gameReducer(state, {
        type: 'UPGRADE_MAIN_TOWER',
        payload: { stat: 'multiShot', count: 4 },
      });
      state = gameReducer(state, {
        type: 'UNLOCK_DROP',
        payload: { dropType: 'hulk_juggernaut' },
      });
      state = gameReducer(state, {
        type: 'UNLOCK_DROP',
        payload: { dropType: 'factory_strider' },
      });
      state = gameReducer(state, { type: 'TOGGLE_AUTO_DEPLOY_DROPS' });
      state = gameReducer(state, { type: 'START_WAVE' });

      const stratagemOrder = ['orbital_barrage', 'jammer_emp', 'gunship_sweep'] as const;
      let castIndex = 0;

      for (let tick = 0; tick < 500; tick++) {
        // Sweep aim smoothly across the firing arc
        const angle = -Math.PI * 0.85 + Math.sin(tick * 0.12) * 0.8;
        state = gameReducer(state, { type: 'AIM_MOVE', payload: { angleRad: angle } });
        if (state.phase === 'playing' && state.stratagemCharge >= 100) {
          const id = stratagemOrder[castIndex % stratagemOrder.length]!;
          castIndex += 1;
          state = gameReducer(state, {
            type: 'CAST_STRATAGEM',
            payload: { stratagemId: id, overcharged: castIndex % 2 === 1 },
          });
        }
        state = stepSimulation(state, 33, rng).state;
        assertStateInvariants(state);

        if (state.phase === 'wave_clear') {
          state = gameReducer(state, { type: 'ADVANCE_WAVE' });
        } else if (state.phase === 'defeat') {
          state = gameReducer(state, { type: 'RETRY_WAVE' });
        }
      }
      return state;
    };

    const run1x = runSoak(1, 9001);
    const run5xA = runSoak(5, 9001);
    const run5xB = runSoak(5, 9001);

    expect(run1x.stats.totalShotsFired).toBeGreaterThan(50);
    expect(run5xA.stats.lifetimeKills).toBeGreaterThan(0);
    // Strict seeded determinism even at 5x speed with directives, napalm, and auto-drops
    expect(run5xA).toEqual(run5xB);
  });
});
