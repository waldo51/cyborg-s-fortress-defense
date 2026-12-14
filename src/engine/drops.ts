import { ARENA_WIDTH, getDropConfig, STRATAGEM_MAX_CHARGE, WALL_Y } from './config';
import { computeDropUnitCombatStats } from './selectors';
import type { DropUnitType, GameEvent, GameState } from './types';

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

  const live = state.enemies.filter((e) => e.hp > 0 && e.y > 40);
  if (live.length === 0) {
    return { x: ARENA_WIDTH / 2, y: defaultY };
  }

  let bestEnemy = live[0]!;
  let bestScore = -1;
  for (let i = 0; i < live.length; i++) {
    const candidate = live[i]!;
    let clusterScore =
      candidate.y * 0.01 + (candidate.type === 'orbital_commander' ? 5 : 1);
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

export function executeOrbitalDrop(
  state: GameState,
  dropType: DropUnitType,
  explicitX?: number,
  explicitY?: number,
): { state: GameState; events: GameEvent[] } {
  if (state.phase !== 'playing') return { state, events: [] };
  const idx = state.dropSlots.findIndex((d) => d.dropType === dropType);
  if (idx < 0) return { state, events: [] };
  const slot = state.dropSlots[idx]!;
  if (!slot.isUnlocked || slot.currentCooldownMs > 0) return { state, events: [] };

  const cfg = getDropConfig(dropType);
  const combat = computeDropUnitCombatStats(dropType, slot.level);
  const landing = chooseOptimalDropPoint(state, cfg.defaultDropY, explicitX, explicitY);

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

  const salvageRank = state.directives.salvage_overclock ?? 0;
  let scrap = state.scrap;
  let waveKilled = state.wave.enemiesKilledThisWave;
  let waveScrap = state.wave.scrapEarnedThisWave;
  let lifetimeKills = state.stats.lifetimeKills;
  let lifetimeScrap = state.stats.lifetimeScrapEarned;
  let totalDamageDealt = state.stats.totalDamageDealt;
  let stratagemCharge = state.stratagemCharge;

  const updatedEnemies = state.enemies.map((e) => ({ ...e }));
  for (let i = 0; i < updatedEnemies.length; i++) {
    const enemy = updatedEnemies[i]!;
    if (enemy.hp <= 0) continue;
    const dx = enemy.x - landing.x;
    const dy = enemy.y - landing.y;
    const rad = cfg.impactRadius + enemy.radius;
    if (dx * dx + dy * dy <= rad * rad) {
      const dmg = Math.max(
        1,
        Math.round(combat.impactDamage * (1 - Math.max(0, enemy.armor - enemy.armorShred) * 0.5)),
      );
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
        const bounty = Math.max(
          1,
          Math.round(enemy.scrapValue * (1 + salvageRank * 0.18)),
        );
        scrap += bounty;
        waveScrap += bounty;
        waveKilled += 1;
        lifetimeKills += 1;
        lifetimeScrap += bounty;
        const chargeGain =
          enemy.type === 'orbital_commander'
            ? 30
            : enemy.type === 'exo_walker'
              ? 15
              : enemy.type === 'shield_breacher'
                ? 10
                : 7;
        stratagemCharge = Math.min(STRATAGEM_MAX_CHARGE, stratagemCharge + chargeGain);
        events.push({
          type: 'ENEMY_KILLED',
          enemyId: enemy.id,
          enemyType: enemy.type,
          x: enemy.x,
          y: enemy.y,
          scrap: bounty,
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
      stratagemCharge,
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
