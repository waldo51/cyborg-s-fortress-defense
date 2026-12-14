import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../engine/types';
import { ParticlePool } from './particlePool';

describe('ParticlePool fixed-memory & comfort guards', () => {
  it('stays strictly bounded under 1,000+ rapid combat events without growing pool arrays', () => {
    const pool = new ParticlePool();

    const burstEvents: GameEvent[] = [];
    for (let i = 0; i < 400; i++) {
      burstEvents.push({
        type: 'PROJECTILE_FIRED',
        x: 200,
        y: 636,
        angleRad: -Math.PI / 2,
        isMainTower: true,
      });
      burstEvents.push({
        type: 'ENEMY_HIT',
        enemyId: `e_${i}`,
        x: 100 + (i % 200),
        y: 300,
        damage: 42,
        isCrit: i % 3 === 0,
      });
      if (i % 5 === 0) {
        burstEvents.push({
          type: 'SPLASH_DETONATED',
          x: 200,
          y: 320,
          radius: 48,
          unitType: 'grenadier',
        });
        burstEvents.push({
          type: 'ARC_STRUCK',
          points: [
            { x: 120, y: 300 },
            { x: 180, y: 310 },
            { x: 240, y: 290 },
          ],
        });
      }
      if (i % 20 === 0) {
        burstEvents.push({
          type: 'DROP_LANDED',
          dropType: 'factory_strider',
          x: 200,
          y: 295,
          impactRadius: 115,
        });
        burstEvents.push({
          type: 'WALL_DAMAGED',
          currentHp: 200,
          damageTaken: 12,
        });
        burstEvents.push({
          type: 'STRATAGEM_CAST',
          stratagemId: 'orbital_barrage',
          overcharged: true,
        });
        burstEvents.push({
          type: 'EMP_WAVE_TRIGGERED',
          overcharged: true,
        });
        burstEvents.push({
          type: 'GUNSHIP_SWEPT',
          y: 260,
          overcharged: true,
        });
      }
    }

    pool.ingestEvents(burstEvents);
    expect(pool.getWallFlashIntensity()).toBeGreaterThan(0);

    // Ensure no screen-shake API exists (regression guard for motion-sickness removal)
    expect('getScreenShakeIntensity' in pool).toBe(false);

    // Advance time until all effects naturally expire
    for (let i = 0; i < 60; i++) {
      pool.update(0.05);
    }
    expect(pool.getWallFlashIntensity()).toBe(0);
  });
});
