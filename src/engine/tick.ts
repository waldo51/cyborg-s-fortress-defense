import {
  ARENA_WIDTH,
  ENEMY_BLUEPRINTS,
  getWaveClearBonus,
  getWaveHpMultiplier,
  getWaveScrapMultiplier,
  MAIN_TOWER_CONFIG,
  MAIN_TOWER_MUZZLE_Y,
  MAIN_TOWER_X,
  MAX_TICK_DT_MS,
  TURRET_ARCHETYPES,
  TURRET_FIRE_CONE_RAD,
  TURRET_TURN_RATE_RAD_PER_SEC,
  WALL_Y,
} from './config';
import { computeWallDamageTaken } from './selectors';
import type {
  DeployedUnitEntity,
  EnemyEntity,
  EnemyType,
  GameEvent,
  GameState,
  ProjectileEntity,
  TurretPriority,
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

function distPointToSegmentSq(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-6) {
    const ex = px - x1;
    const ey = py - y1;
    return ex * ex + ey * ey;
  }
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  const ex = px - cx;
  const ey = py - cy;
  return ex * ex + ey * ey;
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

function findBlockingDeployedUnit(
  enemy: EnemyEntity,
  units: readonly DeployedUnitEntity[],
): DeployedUnitEntity | null {
  for (let i = 0; i < units.length; i++) {
    const unit = units[i]!;
    if (unit.hp <= 0) continue;
    const dx = enemy.x - unit.x;
    const dy = enemy.y - unit.y;
    const engageDist = enemy.radius + unit.radius + 10;
    if (dx * dx + dy * dy <= engageDist * engageDist) {
      return unit;
    }
  }
  return null;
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

  const clonedSlots = initialState.turretSlots.map((slot) => ({
    ...slot,
  })) as GameState['turretSlots'];

  const clonedDrops = initialState.dropSlots.map((drop) => ({
    ...drop,
  })) as GameState['dropSlots'];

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
    dropSlots: clonedDrops,
    deployedUnits: initialState.deployedUnits.map((u) => ({ ...u })),
    enemies: initialState.enemies.map((e) => ({ ...e })),
    projectiles: initialState.projectiles.map((p) => ({
      ...p,
      hitEnemyIds: [...p.hitEnemyIds],
    })),
  };

  const events: GameEvent[] = [];

  // 1. Passive Fabricator Wall Regeneration & Orbital Drop Cooldowns
  if (state.wall.hpRegenPerSec > 0 && state.wall.hp < state.wall.maxHp) {
    state.wall.hp = Math.min(
      state.wall.maxHp,
      state.wall.hp + state.wall.hpRegenPerSec * dtSec,
    );
  }
  for (let d = 0; d < state.dropSlots.length; d++) {
    const drop = state.dropSlots[d];
    if (drop && drop.isUnlocked && drop.currentCooldownMs > 0) {
      drop.currentCooldownMs = Math.max(0, drop.currentCooldownMs - dtMs);
    }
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

  // 3. Enemy Movement, Deployed-Unit Engagement & Wall Attacks
  for (let i = 0; i < state.enemies.length; i++) {
    const enemy = state.enemies[i];
    if (!enemy) continue;

    // Check if blocked by a mid-field deployed Automaton unit
    const blocker = findBlockingDeployedUnit(enemy, state.deployedUnits);
    if (blocker) {
      enemy.attackCooldownMs -= dtMs;
      if (enemy.attackCooldownMs <= 0) {
        enemy.attackCooldownMs += enemy.attackIntervalMs;
        const unitDmg = Math.max(1, Math.round(enemy.damage * (1 - blocker.armor)));
        blocker.hp = Math.max(0, blocker.hp - unitDmg);
      }
      continue;
    }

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

  // 4. Central Automaton Grunt Auto-Fire (supports up to 40 shots/sec at Lv 100!)
  if (state.mainTower.currentCooldownMs > 0) {
    state.mainTower.currentCooldownMs -= dtMs;
  }
  const wantsMainFire = state.aim.isAiming || state.aim.alwaysAutoFire;
  if (wantsMainFire && state.mainTower.currentCooldownMs <= 0) {
    // Allow multiple shots in a single fast 2x tick when cooldownMs < dtMs, capped to 4 bursts/tick
    let burstsThisTick = 0;
    while (state.mainTower.currentCooldownMs <= 0 && burstsThisTick < 4) {
      state.mainTower.currentCooldownMs += state.mainTower.cooldownMs;
      burstsThisTick += 1;

      const shotCount = state.mainTower.projectileCount;
      const baseAngle = state.aim.aimAngleRad;
      const spreadAngle = MAIN_TOWER_CONFIG.multiShotSpreadRad;

      for (let i = 0; i < shotCount; i++) {
        const angleOffset = (i - (shotCount - 1) / 2) * spreadAngle;
        const finalAngle = baseAngle + angleOffset;
        const isCrit = rng() < state.mainTower.critChance;
        const finalDmg = isCrit
          ? Math.round(state.mainTower.damage * state.mainTower.critMultiplier)
          : state.mainTower.damage;

        state.projectiles.push({
          id: `p_${state.nextEntityId++}`,
          x: MAIN_TOWER_X,
          y: MAIN_TOWER_MUZZLE_Y,
          prevX: MAIN_TOWER_X,
          prevY: MAIN_TOWER_MUZZLE_Y,
          vx: Math.cos(finalAngle) * state.mainTower.projectileSpeed,
          vy: Math.sin(finalAngle) * state.mainTower.projectileSpeed,
          radius: 4.5,
          damage: finalDmg,
          isCritical: isCrit,
          pierceRemaining: state.mainTower.pierceCount,
          hitEnemyIds: [],
          source: 'main_tower',
        });
        events.push({
          type: 'PROJECTILE_FIRED',
          x: MAIN_TOWER_X,
          y: MAIN_TOWER_MUZZLE_Y,
          angleRad: finalAngle,
          isMainTower: true,
        });
        state.stats.totalShotsFired += 1;
      }
    }
  } else if (!wantsMainFire && state.mainTower.currentCooldownMs < 0) {
    state.mainTower.currentCooldownMs = 0;
  }

  // 5. Specialized Wall Automaton Units (6 Slots) Targeting & Firing
  const maxTurnStep = TURRET_TURN_RATE_RAD_PER_SEC * dtSec;
  for (let s = 0; s < state.turretSlots.length; s++) {
    const slot = state.turretSlots[s];
    if (!slot || !slot.isUnlocked) continue;

    if (slot.currentCooldownMs > 0) {
      slot.currentCooldownMs -= dtMs;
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

      if (turned.remainingDeltaAbs <= TURRET_FIRE_CONE_RAD) {
        let turretBursts = 0;
        while (slot.currentCooldownMs <= 0 && turretBursts < 3) {
          slot.currentCooldownMs += slot.cooldownMs;
          turretBursts += 1;
          const pSpeed = archetype.projectileSpeed;
          const muzzleX = slot.x + Math.cos(slot.angleRad) * 14;
          const muzzleY = slot.y + Math.sin(slot.angleRad) * 14;

          state.projectiles.push({
            id: `p_${state.nextEntityId++}`,
            x: muzzleX,
            y: muzzleY,
            prevX: slot.x,
            prevY: slot.y,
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
    } else if (slot.currentCooldownMs < 0) {
      slot.currentCooldownMs = 0;
    }
  }

  // 6. Deployed Mid-Field Orbital Drop Units (Juggernaut, Tank, Factory Strider, Drones)
  const newlyFabricated: DeployedUnitEntity[] = [];
  const activeDronesCount = state.deployedUnits.filter(
    (u) => u.unitType === 'strider_drone' && u.hp > 0,
  ).length;
  let dronesSpawnedThisTick = 0;

  for (let u = 0; u < state.deployedUnits.length; u++) {
    const unit = state.deployedUnits[u]!;
    unit.lifetimeRemainingMs -= dtMs;
    if (unit.hp <= 0 || unit.lifetimeRemainingMs <= 0) {
      events.push({
        type: 'DEPLOYED_UNIT_DESTROYED',
        unitType: unit.unitType,
        x: unit.x,
        y: unit.y,
      });
      continue;
    }

    if (unit.currentCooldownMs > 0) {
      unit.currentCooldownMs -= dtMs;
    }

    // Factory Strider periodically fabricates autonomous Strider Drones
    if (unit.unitType === 'factory_strider') {
      unit.spawnTimerMs -= dtMs;
      if (unit.spawnTimerMs <= 0 && activeDronesCount + dronesSpawnedThisTick < 4) {
        unit.spawnTimerMs = 5200;
        dronesSpawnedThisTick += 1;
        const offsetX = (rng() > 0.5 ? 1 : -1) * (32 + rng() * 26);
        const droneX = Math.max(30, Math.min(ARENA_WIDTH - 30, unit.x + offsetX));
        const droneY = Math.min(WALL_Y - 40, unit.y + 24);
        newlyFabricated.push({
          id: `d_${state.nextEntityId++}`,
          unitType: 'strider_drone',
          x: droneX,
          y: droneY,
          radius: 10,
          hp: Math.round(unit.maxHp * 0.14),
          maxHp: Math.round(unit.maxHp * 0.14),
          armor: 0.15,
          damage: Math.max(12, Math.round(unit.damage * 0.28)),
          range: 180,
          cooldownMs: 320,
          currentCooldownMs: 150,
          splashRadius: 0,
          armorPenetration: 0.2,
          projectileSpeed: 640,
          angleRad: -Math.PI / 2,
          targetId: null,
          spawnTimerMs: 0,
          lifetimeRemainingMs: 16000,
          maxLifetimeMs: 16000,
        });
      }
    }

    // Acquire closest enemy within range (prefers nearest enemy to the unit)
    let target: EnemyEntity | null = null;
    let bestDistSq = unit.range * unit.range;
    for (let eIdx = 0; eIdx < state.enemies.length; eIdx++) {
      const candidate = state.enemies[eIdx]!;
      if (candidate.hp <= 0) continue;
      const dx = candidate.x - unit.x;
      const dy = candidate.y - unit.y;
      const dSq = dx * dx + dy * dy;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        target = candidate;
      }
    }

    if (target) {
      unit.targetId = target.id;
      const targetAngle = Math.atan2(target.y - unit.y, target.x - unit.x);
      unit.angleRad = rotateAngleToward(unit.angleRad, targetAngle, maxTurnStep).angleRad;

      if (unit.currentCooldownMs <= 0) {
        unit.currentCooldownMs = unit.cooldownMs;
        const muzzleX = unit.x + Math.cos(unit.angleRad) * (unit.radius + 4);
        const muzzleY = unit.y + Math.sin(unit.angleRad) * (unit.radius + 4);

        state.projectiles.push({
          id: `p_${state.nextEntityId++}`,
          x: muzzleX,
          y: muzzleY,
          prevX: unit.x,
          prevY: unit.y,
          vx: Math.cos(unit.angleRad) * unit.projectileSpeed,
          vy: Math.sin(unit.angleRad) * unit.projectileSpeed,
          radius: unit.splashRadius > 0 ? 5.5 : 3.5,
          damage: unit.damage,
          isCritical: false,
          pierceRemaining: unit.unitType === 'annihilator_tank' ? 1 : 0,
          hitEnemyIds: [],
          splashRadius: unit.splashRadius > 0 ? unit.splashRadius : undefined,
          armorPenetration:
            unit.armorPenetration > 0 ? unit.armorPenetration : undefined,
          source: 'drop_unit',
          sourceDropType: unit.unitType,
        });
        events.push({
          type: 'PROJECTILE_FIRED',
          x: muzzleX,
          y: muzzleY,
          angleRad: unit.angleRad,
          isMainTower: false,
          dropType: unit.unitType,
        });
        state.stats.totalShotsFired += 1;
      }
    } else if (unit.currentCooldownMs < 0) {
      unit.currentCooldownMs = 0;
    }
  }

  state.deployedUnits = [
    ...state.deployedUnits.filter((u) => u.hp > 0 && u.lifetimeRemainingMs > 0),
    ...newlyFabricated,
  ];

  // 7. Projectile Flight, Swept Segment-Circle Direct Hit & AoE Splash Resolution
  const liveProjectiles: ProjectileEntity[] = [];
  for (let pIdx = 0; pIdx < state.projectiles.length; pIdx++) {
    const p = state.projectiles[pIdx];
    if (!p) continue;
    p.prevX = p.x;
    p.prevY = p.y;
    p.x += p.vx * dtSec;
    p.y += p.vy * dtSec;

    if (p.x < -24 || p.x > ARENA_WIDTH + 24 || p.y < -48 || p.y > WALL_Y + 60) {
      continue;
    }

    let projectileConsumed = false;
    for (let eIdx = 0; eIdx < state.enemies.length; eIdx++) {
      const enemy = state.enemies[eIdx];
      if (!enemy || enemy.hp <= 0) continue;
      if (p.hitEnemyIds.includes(enemy.id)) continue;

      const hitRadius = p.radius + enemy.radius;
      const distSq = distPointToSegmentSq(
        enemy.x,
        enemy.y,
        p.prevX,
        p.prevY,
        p.x,
        p.y,
      );
      if (distSq <= hitRadius * hitRadius) {
        if (p.splashRadius !== undefined && p.splashRadius > 0) {
          events.push({
            type: 'SPLASH_DETONATED',
            x: enemy.x,
            y: enemy.y,
            radius: p.splashRadius,
            unitType:
              p.sourceUnitType ??
              (p.sourceDropType && p.sourceDropType !== 'strider_drone'
                ? p.sourceDropType
                : 'grenadier'),
          });

          for (let sIdx = 0; sIdx < state.enemies.length; sIdx++) {
            const splashTarget = state.enemies[sIdx];
            if (!splashTarget || splashTarget.hp <= 0) continue;
            const sdx = enemy.x - splashTarget.x;
            const sdy = enemy.y - splashTarget.y;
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

  // 8. Wave Victory / Stage Completion Check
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
