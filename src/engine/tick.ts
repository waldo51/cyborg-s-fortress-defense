import {
  ARENA_WIDTH,
  ENEMY_BLUEPRINTS,
  getWaveClearBonus,
  getWaveHpMultiplier,
  getWaveScrapMultiplier,
  MAIN_TOWER_CONFIG,
  MAIN_TOWER_X,
  MAIN_TOWER_Y,
  MAX_TICK_DT_MS,
  TURRET_ARCHETYPES,
  TURRET_FIRE_CONE_RAD,
  TURRET_TURN_RATE_RAD_PER_SEC,
  WALL_Y,
} from './config';
import { computeWallDamageTaken } from './selectors';
import type {
  EnemyEntity,
  EnemyType,
  GameEvent,
  GameState,
  ProjectileEntity,
  TurretPriority,
  TurretSlotState,
} from './types';

function normalizeAngleDelta(deltaRad: number): number {
  let d = deltaRad;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function rotateAngleToward(
  currentRad: number,
  targetRad: number,
  maxDeltaRad: number,
): { angleRad: number; remainingDeltaAbs: number } {
  const delta = normalizeAngleDelta(targetRad - currentRad);
  const absDelta = Math.abs(delta);
  if (absDelta <= maxDeltaRad) {
    return { angleRad: targetRad, remainingDeltaAbs: 0 };
  }
  const step = Math.sign(delta) * maxDeltaRad;
  return {
    angleRad: currentRad + step,
    remainingDeltaAbs: absDelta - maxDeltaRad,
  };
}

export function isEnemyInRange(
  tx: number,
  ty: number,
  enemy: EnemyEntity,
  range: number,
): boolean {
  const dx = enemy.x - tx;
  const dy = enemy.y - ty;
  return dx * dx + dy * dy <= range * range;
}

export function acquireTurretTarget(
  tx: number,
  ty: number,
  range: number,
  priority: TurretPriority,
  enemies: readonly EnemyEntity[],
): EnemyEntity | null {
  let best: EnemyEntity | null = null;
  for (let i = 0; i < enemies.length; i++) {
    const enemy = enemies[i];
    if (!enemy || enemy.hp <= 0) continue;
    if (!isEnemyInRange(tx, ty, enemy, range)) continue;

    if (!best) {
      best = enemy;
      continue;
    }

    switch (priority) {
      case 'nearest_to_wall':
        if (enemy.y > best.y) best = enemy;
        break;
      case 'lowest_hp':
        if (enemy.hp < best.hp) best = enemy;
        break;
      case 'highest_hp':
        if (enemy.hp > best.hp) best = enemy;
        break;
    }
  }
  return best;
}

export function spawnEnemy(
  type: EnemyType,
  wave: number,
  id: string,
  rng: () => number,
): EnemyEntity {
  const bp = ENEMY_BLUEPRINTS[type];
  const hpMult = getWaveHpMultiplier(wave);
  const scrapMult = getWaveScrapMultiplier(wave);
  const margin = Math.max(24, bp.radius + 8);
  const x =
    type === 'orbital_commander'
      ? ARENA_WIDTH / 2
      : Math.floor(margin + rng() * (ARENA_WIDTH - margin * 2));
  const scaledHp = Math.round(bp.baseHp * hpMult);

  return {
    id,
    type,
    x,
    y: bp.spawnY,
    radius: bp.radius,
    hp: scaledHp,
    maxHp: scaledHp,
    speed: bp.speed,
    damage: bp.damage,
    scrapValue: Math.max(1, Math.round(bp.baseScrap * scrapMult)),
    armor: bp.armor,
    attackIntervalMs: bp.attackIntervalMs,
    attackCooldownMs: bp.attackIntervalMs,
  };
}

function handleEnemyKill(state: GameState, enemy: EnemyEntity, events: GameEvent[]): void {
  state.scrap += enemy.scrapValue;
  state.wave.scrapEarnedThisWave += enemy.scrapValue;
  state.wave.enemiesKilledThisWave += 1;
  state.stats.lifetimeKills += 1;
  state.stats.lifetimeScrapEarned += enemy.scrapValue;
  events.push({
    type: 'ENEMY_KILLED',
    enemyId: enemy.id,
    enemyType: enemy.type,
    x: enemy.x,
    y: enemy.y,
    scrap: enemy.scrapValue,
  });
}

function handleDefeat(
  state: GameState,
  events: GameEvent[],
): { state: GameState; events: GameEvent[] } {
  state.phase = 'defeat';
  state.aim = { ...state.aim, isAiming: false };
  const maxClearBonus = getWaveClearBonus(state.wave.currentWave);
  const killRatio =
    state.wave.totalEnemiesInWave > 0
      ? state.wave.enemiesKilledThisWave / state.wave.totalEnemiesInWave
      : 0;
  const consolationScrap = Math.floor(maxClearBonus * killRatio * 0.25);

  state.scrap += consolationScrap;
  state.wave.scrapEarnedThisWave += consolationScrap;
  state.wave.lastConsolationScrap = consolationScrap;
  state.stats.lifetimeScrapEarned += consolationScrap;
  events.push({
    type: 'WAVE_FAILED',
    wave: state.wave.currentWave,
    consolationScrap,
  });
  return { state, events };
}

function computeMitigatedDamage(
  rawDamage: number,
  targetArmor: number,
  armorPenetration = 0,
): number {
  const effectiveArmor = Math.max(0, targetArmor * (1 - armorPenetration));
  return Math.max(1, Math.round(rawDamage * (1 - effectiveArmor)));
}

export function stepSimulation(
  initialState: GameState,
  rawDtMs: number,
  rng: () => number = Math.random,
): { state: GameState; events: GameEvent[] } {
  if (initialState.phase !== 'playing' || rawDtMs <= 0) {
    return { state: initialState, events: [] };
  }

  const dtMs = Math.min(rawDtMs, MAX_TICK_DT_MS) * initialState.speedMultiplier;
  const dtSec = dtMs / 1000;

  const clonedSlots = [
    { ...initialState.turretSlots[0] },
    { ...initialState.turretSlots[1] },
    { ...initialState.turretSlots[2] },
    { ...initialState.turretSlots[3] },
  ] as [TurretSlotState, TurretSlotState, TurretSlotState, TurretSlotState];

  const state: GameState = {
    ...initialState,
    aim: { ...initialState.aim },
    wall: { ...initialState.wall },
    mainTower: { ...initialState.mainTower },
    wave: {
      ...initialState.wave,
      spawnQueue: [...initialState.wave.spawnQueue],
    },
    stats: { ...initialState.stats },
    turretSlots: clonedSlots,
    enemies: initialState.enemies.map((e) => ({ ...e })),
    projectiles: initialState.projectiles.map((p) => ({
      ...p,
      hitEnemyIds: [...p.hitEnemyIds],
    })),
  };

  const events: GameEvent[] = [];

  // 1. Passive Fabricator Wall Regeneration
  if (state.wall.hpRegenPerSec > 0 && state.wall.hp < state.wall.maxHp) {
    state.wall.hp = Math.min(
      state.wall.maxHp,
      state.wall.hp + state.wall.hpRegenPerSec * dtSec,
    );
  }

  // 2. Wave Spawner
  if (state.wave.spawnQueue.length > 0) {
    state.wave.nextSpawnDelayMs -= dtMs;
    while (state.wave.nextSpawnDelayMs <= 0 && state.wave.spawnQueue.length > 0) {
      const nextItem = state.wave.spawnQueue.shift();
      if (!nextItem) break;
      const enemyId = `e_${state.nextEntityId++}`;
      state.enemies.push(
        spawnEnemy(nextItem.enemyType, state.wave.currentWave, enemyId, rng),
      );
      state.wave.enemiesSpawnedCount += 1;
      state.wave.nextSpawnDelayMs += nextItem.spawnDelayMs;
    }
  }

  // 3. Enemy Movement & Wall Attacks
  for (let i = 0; i < state.enemies.length; i++) {
    const enemy = state.enemies[i];
    if (!enemy) continue;
    const targetY = WALL_Y - enemy.radius;

    if (enemy.y < targetY) {
      enemy.y += enemy.speed * dtSec;
      if (enemy.y > targetY) enemy.y = targetY;
    } else {
      enemy.attackCooldownMs -= dtMs;
      if (enemy.attackCooldownMs <= 0) {
        enemy.attackCooldownMs += enemy.attackIntervalMs;
        const netDmg = computeWallDamageTaken(enemy.damage, state.wall.armor);
        state.wall.hp = Math.max(0, state.wall.hp - netDmg);
        events.push({
          type: 'WALL_DAMAGED',
          currentHp: state.wall.hp,
          damageTaken: netDmg,
        });

        if (state.wall.hp <= 0) {
          return handleDefeat(state, events);
        }
      }
    }
  }

  // 4. Central Automaton Grunt Auto-Fire
  if (state.mainTower.currentCooldownMs > 0) {
    state.mainTower.currentCooldownMs = Math.max(
      0,
      state.mainTower.currentCooldownMs - dtMs,
    );
  }
  const shouldFireMain =
    (state.aim.isAiming || state.aim.alwaysAutoFire) &&
    state.mainTower.currentCooldownMs <= 0;

  if (shouldFireMain) {
    state.mainTower.currentCooldownMs = state.mainTower.cooldownMs;
    const shotCount = state.mainTower.projectileCount;
    const baseAngle = state.aim.aimAngleRad;
    const spreadAngle = MAIN_TOWER_CONFIG.multiShotSpreadRad;

    for (let i = 0; i < shotCount; i++) {
      const angleOffset = (i - (shotCount - 1) / 2) * spreadAngle;
      const finalAngle = baseAngle + angleOffset;
      const isCrit = rng() < state.mainTower.critChance;
      const finalDmg = isCrit
        ? state.mainTower.damage * MAIN_TOWER_CONFIG.critMultiplier
        : state.mainTower.damage;

      state.projectiles.push({
        id: `p_${state.nextEntityId++}`,
        x: MAIN_TOWER_X,
        y: MAIN_TOWER_Y - 12,
        vx: Math.cos(finalAngle) * state.mainTower.projectileSpeed,
        vy: Math.sin(finalAngle) * state.mainTower.projectileSpeed,
        radius: 4,
        damage: finalDmg,
        isCritical: isCrit,
        pierceRemaining: state.mainTower.pierceCount,
        hitEnemyIds: [],
        source: 'main_tower',
      });
      events.push({
        type: 'PROJECTILE_FIRED',
        x: MAIN_TOWER_X,
        y: MAIN_TOWER_Y - 12,
        angleRad: finalAngle,
        isMainTower: true,
      });
      state.stats.totalShotsFired += 1;
    }
  }

  // 5. Specialized Automaton Units Targeting, Smooth Rotation & Firing
  const maxTurnStep = TURRET_TURN_RATE_RAD_PER_SEC * dtSec;
  for (let s = 0; s < state.turretSlots.length; s++) {
    const slot = state.turretSlots[s];
    if (!slot || !slot.isUnlocked) continue;

    if (slot.currentCooldownMs > 0) {
      slot.currentCooldownMs = Math.max(0, slot.currentCooldownMs - dtMs);
    }

    const archetype = TURRET_ARCHETYPES[slot.slotIndex];
    let target =
      slot.targetId !== null
        ? state.enemies.find((e) => e.id === slot.targetId && e.hp > 0) ?? null
        : null;

    if (!target || !isEnemyInRange(slot.x, slot.y, target, slot.range)) {
      target = acquireTurretTarget(
        slot.x,
        slot.y,
        slot.range,
        slot.targetingPriority,
        state.enemies,
      );
      slot.targetId = target ? target.id : null;
    }

    if (target) {
      const targetAngle = Math.atan2(target.y - slot.y, target.x - slot.x);
      const turned = rotateAngleToward(slot.angleRad, targetAngle, maxTurnStep);
      slot.angleRad = turned.angleRad;

      if (
        slot.currentCooldownMs <= 0 &&
        turned.remainingDeltaAbs <= TURRET_FIRE_CONE_RAD
      ) {
        slot.currentCooldownMs = slot.cooldownMs;
        const pSpeed = archetype.projectileSpeed;
        const muzzleX = slot.x + Math.cos(slot.angleRad) * 14;
        const muzzleY = slot.y + Math.sin(slot.angleRad) * 14;

        state.projectiles.push({
          id: `p_${state.nextEntityId++}`,
          x: muzzleX,
          y: muzzleY,
          vx: Math.cos(slot.angleRad) * pSpeed,
          vy: Math.sin(slot.angleRad) * pSpeed,
          radius: archetype.projectileRadius,
          damage: slot.damage,
          isCritical: false,
          pierceRemaining: archetype.pierceCount,
          hitEnemyIds: [],
          splashRadius: slot.splashRadius > 0 ? slot.splashRadius : undefined,
          armorPenetration:
            archetype.armorPenetration > 0 ? archetype.armorPenetration : undefined,
          source: 'turret',
          sourceSlotIndex: slot.slotIndex,
          sourceUnitType: slot.unitType,
        });

        events.push({
          type: 'PROJECTILE_FIRED',
          x: muzzleX,
          y: muzzleY,
          angleRad: slot.angleRad,
          isMainTower: false,
          unitType: slot.unitType,
        });
        state.stats.totalShotsFired += 1;
      }
    }
  }

  // 6. Projectile Flight, Direct Hit & AoE Splash Resolution
  const liveProjectiles: ProjectileEntity[] = [];
  for (let pIdx = 0; pIdx < state.projectiles.length; pIdx++) {
    const p = state.projectiles[pIdx];
    if (!p) continue;
    p.x += p.vx * dtSec;
    p.y += p.vy * dtSec;

    if (p.x < -16 || p.x > ARENA_WIDTH + 16 || p.y < -40 || p.y > WALL_Y + 16) {
      continue;
    }

    let projectileConsumed = false;
    for (let eIdx = 0; eIdx < state.enemies.length; eIdx++) {
      const enemy = state.enemies[eIdx];
      if (!enemy || enemy.hp <= 0) continue;
      if (p.hitEnemyIds.includes(enemy.id)) continue;

      const dx = p.x - enemy.x;
      const dy = p.y - enemy.y;
      const hitRadius = p.radius + enemy.radius;
      if (dx * dx + dy * dy <= hitRadius * hitRadius) {
        if (p.splashRadius !== undefined && p.splashRadius > 0) {
          events.push({
            type: 'SPLASH_DETONATED',
            x: p.x,
            y: p.y,
            radius: p.splashRadius,
            unitType: p.sourceUnitType ?? 'grenadier',
          });

          for (let sIdx = 0; sIdx < state.enemies.length; sIdx++) {
            const splashTarget = state.enemies[sIdx];
            if (!splashTarget || splashTarget.hp <= 0) continue;
            const sdx = p.x - splashTarget.x;
            const sdy = p.y - splashTarget.y;
            const effectiveRadius = p.splashRadius + splashTarget.radius;
            if (sdx * sdx + sdy * sdy <= effectiveRadius * effectiveRadius) {
              const splashDmg = computeMitigatedDamage(
                p.damage,
                splashTarget.armor,
                p.armorPenetration,
              );
              splashTarget.hp -= splashDmg;
              state.stats.totalDamageDealt += splashDmg;
              events.push({
                type: 'ENEMY_HIT',
                enemyId: splashTarget.id,
                x: splashTarget.x,
                y: splashTarget.y,
                damage: splashDmg,
                isCrit: false,
                isSplash: true,
              });
              if (splashTarget.hp <= 0) {
                handleEnemyKill(state, splashTarget, events);
              }
            }
          }
          projectileConsumed = true;
          break;
        } else {
          const mitigatedDmg = computeMitigatedDamage(
            p.damage,
            enemy.armor,
            p.armorPenetration,
          );
          enemy.hp -= mitigatedDmg;
          state.stats.totalDamageDealt += mitigatedDmg;
          p.hitEnemyIds.push(enemy.id);
          events.push({
            type: 'ENEMY_HIT',
            enemyId: enemy.id,
            x: enemy.x,
            y: enemy.y,
            damage: mitigatedDmg,
            isCrit: p.isCritical,
          });
          if (enemy.hp <= 0) {
            handleEnemyKill(state, enemy, events);
          }

          if (p.pierceRemaining > 0) {
            p.pierceRemaining -= 1;
          } else {
            projectileConsumed = true;
            break;
          }
        }
      }
    }

    if (!projectileConsumed) {
      liveProjectiles.push(p);
    }
  }

  state.projectiles = liveProjectiles;
  state.enemies = state.enemies.filter((e) => e.hp > 0);

  // 7. Wave Victory / Stage Completion Check
  if (
    state.wave.spawnQueue.length === 0 &&
    state.enemies.length === 0 &&
    state.wave.enemiesSpawnedCount >= state.wave.totalEnemiesInWave &&
    state.wave.totalEnemiesInWave > 0
  ) {
    const waveClearBonus = getWaveClearBonus(state.wave.currentWave);
    state.scrap += waveClearBonus;
    state.wave.scrapEarnedThisWave += waveClearBonus;
    state.wave.lastWaveClearBonus = waveClearBonus;
    state.stats.lifetimeScrapEarned += waveClearBonus;
    state.phase = 'wave_clear';
    state.aim = { ...state.aim, isAiming: false };
    state.wave.highestWave = Math.max(state.wave.highestWave, state.wave.currentWave);
    events.push({
      type: 'WAVE_CLEARED',
      wave: state.wave.currentWave,
      bonusScrap: waveClearBonus,
    });
  }

  return { state, events };
}
