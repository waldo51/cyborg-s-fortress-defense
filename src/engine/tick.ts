import {
  ARENA_WIDTH,
  DETECTOR_CRIT_BONUS,
  DETECTOR_MAX_RAD,
  DETECTOR_MIN_RAD,
  DETECTOR_SWEEP_SPEED_RAD_PER_SEC,
  ENEMY_BEACON_CONFIG,
  ENEMY_BLUEPRINTS,
  getWaveClearBonus,
  getWaveHpMultiplier,
  getWaveScrapMultiplier,
  MAIN_TOWER_CONFIG,
  MAIN_TOWER_MUZZLE_Y,
  MAIN_TOWER_X,
  MAX_SIM_SUBSTEP_MS,
  MAX_TICK_DT_MS,
  STRATAGEM_MAX_CHARGE,
  TURRET_ARCHETYPES,
  TURRET_FIRE_CONE_RAD,
  TURRET_TURN_RATE_RAD_PER_SEC,
  WALL_Y,
} from './config';
import { executeOrbitalDrop } from './drops';
import {
  computeWallDamageTaken,
  getAvailableDirectiveChoices,
  getUnclaimedDirectiveCount,
  isPointInDetectorBeam,
} from './selectors';
import type {
  DeployedUnitEntity,
  EnemyBeaconEntity,
  EnemyBeaconType,
  EnemyEntity,
  EnemyType,
  GameEvent,
  GameState,
  HazardZoneEntity,
  ProjectileEntity,
  TurretPriority,
  Vector2D,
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
    slowFactor: 0,
    slowRemainingMs: 0,
    burnDps: 0,
    burnRemainingMs: 0,
    armorShred: 0,
  };
}

function getKillStratagemCharge(type: EnemyType): number {
  switch (type) {
    case 'orbital_commander':
      return 30;
    case 'exo_walker':
      return 15;
    case 'shield_breacher':
      return 10;
    case 'drop_trooper':
      return 7;
  }
}

function handleEnemyKill(
  state: GameState,
  enemy: EnemyEntity,
  events: GameEvent[],
  allowVolatileChain = true,
): void {
  const salvageRank = state.directives.salvage_overclock ?? 0;
  const scrapEarned = Math.max(
    1,
    Math.round(enemy.scrapValue * (1 + salvageRank * 0.18)),
  );

  state.scrap += scrapEarned;
  state.wave.scrapEarnedThisWave += scrapEarned;
  state.wave.enemiesKilledThisWave += 1;
  state.stats.lifetimeKills += 1;
  state.stats.lifetimeScrapEarned += scrapEarned;
  state.stratagemCharge = Math.min(
    STRATAGEM_MAX_CHARGE,
    state.stratagemCharge + getKillStratagemCharge(enemy.type),
  );
  events.push({
    type: 'ENEMY_KILLED',
    enemyId: enemy.id,
    enemyType: enemy.type,
    x: enemy.x,
    y: enemy.y,
    scrap: scrapEarned,
  });

  // Volatile Kills Directive: dead enemy detonates in plasma AoE
  const volatileRank = state.directives.volatile_kills ?? 0;
  if (allowVolatileChain && volatileRank > 0) {
    const blastRadius = 42 + (volatileRank - 1) * 8;
    const blastDmg = Math.max(
      8,
      Math.round(enemy.maxHp * (0.18 + (volatileRank - 1) * 0.06)),
    );
    events.push({
      type: 'SPLASH_DETONATED',
      x: enemy.x,
      y: enemy.y,
      radius: blastRadius,
      unitType: 'volatile',
    });

    for (let i = 0; i < state.enemies.length; i++) {
      const other = state.enemies[i];
      if (!other || other.id === enemy.id || other.hp <= 0) continue;
      const dx = other.x - enemy.x;
      const dy = other.y - enemy.y;
      const r = blastRadius + other.radius;
      if (dx * dx + dy * dy <= r * r) {
        const dmg = computeMitigatedDamage(blastDmg, other.armor, 0.25, other.armorShred);
        other.hp -= dmg;
        state.stats.totalDamageDealt += dmg;
        events.push({
          type: 'ENEMY_HIT',
          enemyId: other.id,
          x: other.x,
          y: other.y,
          damage: dmg,
          isCrit: false,
          isSplash: true,
        });
        if (other.hp <= 0) {
          handleEnemyKill(state, other, events, false);
        }
      }
    }
  }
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
  armorShred = 0,
): number {
  const shreddedArmor = Math.max(0, targetArmor - armorShred);
  const effectiveArmor = Math.max(0, shreddedArmor * (1 - armorPenetration));
  return Math.max(1, Math.round(rawDamage * (1 - effectiveArmor)));
}

function applyProjectileStatusEffects(
  enemy: EnemyEntity,
  p: ProjectileEntity,
  globalCryoSlow: number,
): void {
  const slow = Math.max(p.applySlowFactor ?? 0, globalCryoSlow);
  if (slow > 0) {
    enemy.slowFactor = Math.max(enemy.slowFactor, slow);
    enemy.slowRemainingMs = Math.max(enemy.slowRemainingMs, 2500);
  }
  if (p.applyBurnPctPerSec && p.applyBurnPctPerSec > 0) {
    const burnDps = Math.max(4, enemy.maxHp * p.applyBurnPctPerSec);
    enemy.burnDps = Math.max(enemy.burnDps, burnDps);
    enemy.burnRemainingMs = Math.max(enemy.burnRemainingMs, 3500);
  }
  if (p.applyArmorShred && p.applyArmorShred > 0) {
    enemy.armorShred = Math.min(0.35, Math.max(enemy.armorShred, p.applyArmorShred));
  }
}

function triggerChainArcLightning(
  state: GameState,
  originEnemy: EnemyEntity,
  baseDamage: number,
  events: GameEvent[],
): void {
  const hitIds = new Set<string>([originEnemy.id]);
  const arcPoints: Vector2D[] = [{ x: originEnemy.x, y: originEnemy.y }];
  let currentX = originEnemy.x;
  let currentY = originEnemy.y;
  const arcDmgRaw = Math.max(2, Math.round(baseDamage * 0.65));

  for (let jump = 0; jump < 3; jump++) {
    let closest: EnemyEntity | null = null;
    let bestDistSq = 135 * 135;
    for (let i = 0; i < state.enemies.length; i++) {
      const candidate = state.enemies[i];
      if (!candidate || candidate.hp <= 0 || hitIds.has(candidate.id)) continue;
      const dx = candidate.x - currentX;
      const dy = candidate.y - currentY;
      const dSq = dx * dx + dy * dy;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        closest = candidate;
      }
    }
    if (!closest) break;

    hitIds.add(closest.id);
    arcPoints.push({ x: closest.x, y: closest.y });
    currentX = closest.x;
    currentY = closest.y;

    const dmg = computeMitigatedDamage(arcDmgRaw, closest.armor, 0.2, closest.armorShred);
    closest.hp -= dmg;
    state.stats.totalDamageDealt += dmg;
    events.push({
      type: 'ENEMY_HIT',
      enemyId: closest.id,
      x: closest.x,
      y: closest.y,
      damage: dmg,
      isCrit: false,
    });
    if (closest.hp <= 0) {
      handleEnemyKill(state, closest, events);
    }
  }

  if (arcPoints.length >= 2) {
    events.push({ type: 'ARC_STRUCK', points: arcPoints });
  }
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

  const totalDtMs = Math.min(rawDtMs, MAX_TICK_DT_MS) * initialState.speedMultiplier;
  if (totalDtMs <= MAX_SIM_SUBSTEP_MS) {
    return stepSingleSubstep(initialState, totalDtMs, rng);
  }

  let currentState = initialState;
  const allEvents: GameEvent[] = [];
  let remainingMs = totalDtMs;

  while (remainingMs > 1e-6 && currentState.phase === 'playing') {
    const sliceMs = Math.min(remainingMs, MAX_SIM_SUBSTEP_MS);
    remainingMs -= sliceMs;
    const res = stepSingleSubstep(currentState, sliceMs, rng);
    currentState = res.state;
    if (res.events.length > 0) {
      allEvents.push(...res.events);
    }
  }

  return { state: currentState, events: allEvents };
}

function stepSingleSubstep(
  initialState: GameState,
  dtMs: number,
  rng: () => number,
): { state: GameState; events: GameEvent[] } {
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
    directives: { ...initialState.directives },
    turretSlots: clonedSlots,
    dropSlots: clonedDrops,
    deployedUnits: initialState.deployedUnits.map((u) => ({ ...u })),
    hazardZones: initialState.hazardZones.map((z) => ({ ...z })),
    enemyBeacons: initialState.enemyBeacons.map((b) => ({ ...b })),
    pendingBarrageShells: initialState.pendingBarrageShells.map((s) => ({ ...s })),
    pendingGunshipPasses: initialState.pendingGunshipPasses.map((p) => ({ ...p })),
    enemies: initialState.enemies.map((e) => ({ ...e })),
    projectiles: initialState.projectiles.map((p) => ({
      ...p,
      hitEnemyIds: [...p.hitEnemyIds],
    })),
  };

  const events: GameEvent[] = [];

  const cryoRank = state.directives.cryo ?? 0;
  const globalCryoSlow = cryoRank > 0 ? Math.min(0.6, 0.25 + (cryoRank - 1) * 0.08) : 0;
  const thermiteRank = state.directives.thermite ?? 0;
  const thermiteBurnPct = thermiteRank > 0 ? 0.035 + (thermiteRank - 1) * 0.015 : 0;
  const chainArcRank = state.directives.chain_arc ?? 0;
  const chainArcInterval = chainArcRank > 0 ? Math.max(2, 7 - chainArcRank) : 0;
  const ricochetRank = state.directives.ricochet ?? 0;
  const salvageRank = state.directives.salvage_overclock ?? 0;

  // 1. Passive Fabricator Wall Regeneration, Detector Tower Sweep & Drop Cooldowns
  state.detectorAngleRad +=
    state.detectorDirection * DETECTOR_SWEEP_SPEED_RAD_PER_SEC * dtSec;
  if (state.detectorAngleRad >= DETECTOR_MAX_RAD) {
    state.detectorAngleRad = DETECTOR_MAX_RAD;
    state.detectorDirection = -1;
  } else if (state.detectorAngleRad <= DETECTOR_MIN_RAD) {
    state.detectorAngleRad = DETECTOR_MIN_RAD;
    state.detectorDirection = 1;
  }

  if (state.wall.hpRegenPerSec > 0 && state.wall.hp < state.wall.maxHp) {
    state.wall.hp = Math.min(
      state.wall.maxHp,
      state.wall.hp + state.wall.hpRegenPerSec * dtSec,
    );
  }
  const dropRechargeMult = 1 + salvageRank * 0.15;
  for (let d = 0; d < state.dropSlots.length; d++) {
    const drop = state.dropSlots[d];
    if (drop && drop.isUnlocked && drop.currentCooldownMs > 0) {
      drop.currentCooldownMs = Math.max(0, drop.currentCooldownMs - dtMs * dropRechargeMult);
    }
  }

  // 1.5 Auto-Deploy Orbital Drops when enabled and enemies are in the combat zone
  if (
    state.autoDeployDrops &&
    state.enemies.some((e) => e.hp > 0 && e.y > 40)
  ) {
    for (let d = 0; d < state.dropSlots.length; d++) {
      const drop = state.dropSlots[d];
      if (drop && drop.isUnlocked && drop.currentCooldownMs <= 0) {
        const deployed = executeOrbitalDrop(state, drop.dropType);
        if (deployed.events.length > 0) {
          state.scrap = deployed.state.scrap;
          state.nextEntityId = deployed.state.nextEntityId;
          state.dropSlots = deployed.state.dropSlots;
          state.deployedUnits = deployed.state.deployedUnits;
          state.enemies = deployed.state.enemies;
          state.stratagemCharge = deployed.state.stratagemCharge;
          state.wave = deployed.state.wave;
          state.stats = deployed.state.stats;
          events.push(...deployed.events);
        }
      }
    }
  }

  // 2. Wave Spawner & Enemy Stratagem Beacons (Hellpods + Eagle Airstrikes)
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

    // Spawn Human Stratagem Beacons on Wave 2+ while wave reinforcements remain
    if (
      state.wave.currentWave >= ENEMY_BEACON_CONFIG.hellpodMinWave &&
      state.enemyBeacons.length < ENEMY_BEACON_CONFIG.maxActiveBeacons
    ) {
      state.wave.nextBeaconDelayMs -= dtMs;
      if (state.wave.nextBeaconDelayMs <= 0) {
        const wave = state.wave.currentWave;
        const canEagle = wave >= ENEMY_BEACON_CONFIG.eagleMinWave;
        const beaconType: EnemyBeaconType =
          canEagle && rng() < 0.48 ? 'eagle_airstrike' : 'hellpod_reinforcement';
        const bx = Math.floor(54 + rng() * (ARENA_WIDTH - 108));
        const by = Math.floor(200 + rng() * 160);
        const w = wave - 1;
        const hpScale = 1 + 0.18 * w + 0.018 * w * w;
        const scrapMult = getWaveScrapMultiplier(wave);
        const maxHp = Math.round(
          (beaconType === 'eagle_airstrike'
            ? ENEMY_BEACON_CONFIG.eagleBaseHp
            : ENEMY_BEACON_CONFIG.hellpodBaseHp) * hpScale,
        );
        const maxCountdownMs =
          beaconType === 'eagle_airstrike'
            ? ENEMY_BEACON_CONFIG.eagleCountdownMs
            : ENEMY_BEACON_CONFIG.hellpodCountdownMs;
        const scrapBounty = Math.max(
          5,
          Math.round(
            (beaconType === 'eagle_airstrike'
              ? ENEMY_BEACON_CONFIG.eagleBaseBounty
              : ENEMY_BEACON_CONFIG.hellpodBaseBounty) * scrapMult,
          ),
        );
        const beacon: EnemyBeaconEntity = {
          id: `b_${state.nextEntityId++}`,
          beaconType,
          x: bx,
          y: by,
          radius: ENEMY_BEACON_CONFIG.radius,
          hp: maxHp,
          maxHp,
          countdownMs: maxCountdownMs,
          maxCountdownMs,
          scrapBounty,
        };
        state.enemyBeacons.push(beacon);
        events.push({
          type: 'BEACON_SPAWNED',
          beaconId: beacon.id,
          beaconType: beacon.beaconType,
          x: beacon.x,
          y: beacon.y,
        });
        state.wave.nextBeaconDelayMs = Math.max(6500, 11500 - wave * 180);
      }
    }
  }

  // 2.2 Tick active Enemy Stratagem Beacons (countdown -> Hellpod drop or Eagle Strafe!)
  for (let bIdx = 0; bIdx < state.enemyBeacons.length; bIdx++) {
    const beacon = state.enemyBeacons[bIdx];
    if (!beacon || beacon.hp <= 0) continue;
    beacon.countdownMs -= dtMs;
    if (beacon.countdownMs <= 0) {
      beacon.hp = 0;
      const wave = state.wave.currentWave;
      if (beacon.beaconType === 'hellpod_reinforcement') {
        const squadTypes: EnemyType[] =
          wave >= 4
            ? ['shield_breacher', 'drop_trooper', 'drop_trooper']
            : ['drop_trooper', 'drop_trooper'];
        for (let s = 0; s < squadTypes.length; s++) {
          const eType = squadTypes[s]!;
          const spawned = spawnEnemy(eType, wave, `e_${state.nextEntityId++}`, rng);
          const offsetX = (s - (squadTypes.length - 1) / 2) * 24;
          spawned.x = Math.max(26, Math.min(ARENA_WIDTH - 26, beacon.x + offsetX));
          spawned.y = Math.min(WALL_Y - spawned.radius - 20, beacon.y + (s % 2) * 14);
          state.enemies.push(spawned);
          state.wave.totalEnemiesInWave += 1;
          state.wave.enemiesSpawnedCount += 1;
        }
        events.push({
          type: 'HELLPOD_LANDED',
          x: beacon.x,
          y: beacon.y,
          squadSize: squadTypes.length,
        });
      } else {
        // Eagle Airstrike strafes deployed units in the lane AND bombs the Fabricator Wall
        const strafeScale = 1 + 0.12 * (wave - 1);
        const unitDmg = Math.round(ENEMY_BEACON_CONFIG.eagleUnitBaseDamage * strafeScale);
        for (let uIdx = 0; uIdx < state.deployedUnits.length; uIdx++) {
          const unit = state.deployedUnits[uIdx]!;
          if (unit.hp > 0 && Math.abs(unit.y - beacon.y) <= 68) {
            unit.hp = Math.max(0, unit.hp - Math.round(unitDmg * (1 - unit.armor)));
          }
        }
        const rawWallDmg = Math.round(
          ENEMY_BEACON_CONFIG.eagleWallBaseDamage * strafeScale,
        );
        const netWallDmg = computeWallDamageTaken(rawWallDmg, state.wall.armor);
        state.wall.hp = Math.max(0, state.wall.hp - netWallDmg);
        events.push({
          type: 'EAGLE_STRAFED',
          y: beacon.y,
          damageToWall: netWallDmg,
        });
        events.push({
          type: 'WALL_DAMAGED',
          currentHp: state.wall.hp,
          damageTaken: netWallDmg,
        });
        if (state.wall.hp <= 0) {
          return handleDefeat(state, events);
        }
      }
    }
  }
  state.enemyBeacons = state.enemyBeacons.filter((b) => b.hp > 0);

  // 2.3 Tick Pending Collective Stratagems (380mm Orbital Barrage & Gunship Sweep)
  if (state.pendingBarrageShells.length > 0) {
    const remainingShells: GameState['pendingBarrageShells'] = [];
    for (let sIdx = 0; sIdx < state.pendingBarrageShells.length; sIdx++) {
      const shell = state.pendingBarrageShells[sIdx]!;
      shell.delayMs -= dtMs;
      if (shell.delayMs > 0) {
        remainingShells.push(shell);
        continue;
      }

      events.push({
        type: 'SPLASH_DETONATED',
        x: shell.x,
        y: shell.y,
        radius: shell.radius,
        unitType: shell.overcharged ? 'factory_strider' : 'grenadier',
      });

      for (let i = 0; i < state.enemies.length; i++) {
        const enemy = state.enemies[i];
        if (!enemy || enemy.hp <= 0) continue;
        const dx = enemy.x - shell.x;
        const dy = enemy.y - shell.y;
        const r = shell.radius + enemy.radius;
        if (dx * dx + dy * dy <= r * r) {
          const dmg = computeMitigatedDamage(
            shell.damage,
            enemy.armor,
            0.4,
            enemy.armorShred,
          );
          enemy.hp -= dmg;
          state.stats.totalDamageDealt += dmg;
          events.push({
            type: 'ENEMY_HIT',
            enemyId: enemy.id,
            x: enemy.x,
            y: enemy.y,
            damage: dmg,
            isCrit: shell.overcharged,
            isSplash: true,
          });
          if (enemy.hp <= 0) {
            handleEnemyKill(state, enemy, events);
          }
        }
      }

      for (let bIdx = 0; bIdx < state.enemyBeacons.length; bIdx++) {
        const beacon = state.enemyBeacons[bIdx];
        if (!beacon || beacon.hp <= 0) continue;
        const dx = beacon.x - shell.x;
        const dy = beacon.y - shell.y;
        const r = shell.radius + beacon.radius;
        if (dx * dx + dy * dy <= r * r) {
          beacon.hp -= shell.damage;
          state.stats.totalDamageDealt += shell.damage;
          events.push({
            type: 'ENEMY_HIT',
            enemyId: beacon.id,
            x: beacon.x,
            y: beacon.y,
            damage: shell.damage,
            isCrit: shell.overcharged,
            isSplash: true,
          });
          if (beacon.hp <= 0) {
            const bounty = Math.max(
              1,
              Math.round(beacon.scrapBounty * (1 + salvageRank * 0.18)),
            );
            state.scrap += bounty;
            state.wave.scrapEarnedThisWave += bounty;
            state.stats.lifetimeScrapEarned += bounty;
            state.stratagemCharge = Math.min(
              STRATAGEM_MAX_CHARGE,
              state.stratagemCharge + 18,
            );
            events.push({
              type: 'BEACON_DESTROYED',
              beaconId: beacon.id,
              beaconType: beacon.beaconType,
              x: beacon.x,
              y: beacon.y,
              scrap: bounty,
            });
          }
        }
      }
    }
    state.pendingBarrageShells = remainingShells;
  }

  if (state.pendingGunshipPasses.length > 0) {
    const remainingPasses: GameState['pendingGunshipPasses'] = [];
    for (let gIdx = 0; gIdx < state.pendingGunshipPasses.length; gIdx++) {
      const pass = state.pendingGunshipPasses[gIdx]!;
      pass.delayMs -= dtMs;
      if (pass.delayMs > 0) {
        remainingPasses.push(pass);
        continue;
      }

      events.push({
        type: 'GUNSHIP_SWEPT',
        y: pass.y,
        overcharged: pass.overcharged,
      });

      for (let i = 0; i < state.enemies.length; i++) {
        const enemy = state.enemies[i];
        if (!enemy || enemy.hp <= 0) continue;
        if (Math.abs(enemy.y - pass.y) <= 95 + enemy.radius) {
          const dmg = computeMitigatedDamage(
            pass.damage,
            enemy.armor,
            0.35,
            enemy.armorShred,
          );
          enemy.hp -= dmg;
          state.stats.totalDamageDealt += dmg;
          if (pass.overcharged) {
            const burnDps = Math.max(6, enemy.maxHp * 0.06);
            enemy.burnDps = Math.max(enemy.burnDps, burnDps);
            enemy.burnRemainingMs = Math.max(enemy.burnRemainingMs, 3500);
          }
          events.push({
            type: 'ENEMY_HIT',
            enemyId: enemy.id,
            x: enemy.x,
            y: enemy.y,
            damage: dmg,
            isCrit: pass.overcharged,
            isSplash: true,
          });
          if (enemy.hp <= 0) {
            handleEnemyKill(state, enemy, events);
          }
        }
      }

      for (let bIdx = 0; bIdx < state.enemyBeacons.length; bIdx++) {
        const beacon = state.enemyBeacons[bIdx];
        if (!beacon || beacon.hp <= 0) continue;
        if (Math.abs(beacon.y - pass.y) <= 95 + beacon.radius) {
          beacon.hp -= pass.damage;
          state.stats.totalDamageDealt += pass.damage;
          events.push({
            type: 'ENEMY_HIT',
            enemyId: beacon.id,
            x: beacon.x,
            y: beacon.y,
            damage: pass.damage,
            isCrit: pass.overcharged,
            isSplash: true,
          });
          if (beacon.hp <= 0) {
            const bounty = Math.max(
              1,
              Math.round(beacon.scrapBounty * (1 + salvageRank * 0.18)),
            );
            state.scrap += bounty;
            state.wave.scrapEarnedThisWave += bounty;
            state.stats.lifetimeScrapEarned += bounty;
            state.stratagemCharge = Math.min(
              STRATAGEM_MAX_CHARGE,
              state.stratagemCharge + 18,
            );
            events.push({
              type: 'BEACON_DESTROYED',
              beaconId: beacon.id,
              beaconType: beacon.beaconType,
              x: beacon.x,
              y: beacon.y,
              scrap: bounty,
            });
          }
        }
      }
    }
    state.pendingGunshipPasses = remainingPasses;
  }
  state.enemyBeacons = state.enemyBeacons.filter((b) => b.hp > 0);

  // 2.5 Napalm Hazard Zones (from Napalm Mortar evolution)
  const liveZones: HazardZoneEntity[] = [];
  for (let z = 0; z < state.hazardZones.length; z++) {
    const zone = state.hazardZones[z]!;
    zone.remainingMs -= dtMs;
    if (zone.remainingMs <= 0) continue;

    zone.tickAccumulatorMs += dtMs;
    if (zone.tickAccumulatorMs >= 250) {
      const pulses = Math.floor(zone.tickAccumulatorMs / 250);
      zone.tickAccumulatorMs -= pulses * 250;
      const pulseDmg = Math.max(1, Math.round(zone.dps * 0.25 * pulses));
      for (let i = 0; i < state.enemies.length; i++) {
        const enemy = state.enemies[i];
        if (!enemy || enemy.hp <= 0) continue;
        const dx = enemy.x - zone.x;
        const dy = enemy.y - zone.y;
        const r = zone.radius + enemy.radius;
        if (dx * dx + dy * dy <= r * r) {
          enemy.hp -= pulseDmg;
          state.stats.totalDamageDealt += pulseDmg;
          enemy.burnDps = Math.max(enemy.burnDps, zone.dps * 0.5);
          enemy.burnRemainingMs = Math.max(enemy.burnRemainingMs, 1500);
          events.push({
            type: 'ENEMY_HIT',
            enemyId: enemy.id,
            x: enemy.x,
            y: enemy.y,
            damage: pulseDmg,
            isCrit: false,
            isSplash: true,
          });
          if (enemy.hp <= 0) {
            handleEnemyKill(state, enemy, events);
          }
        }
      }
    }
    liveZones.push(zone);
  }
  state.hazardZones = liveZones;

  // 3. Enemy Status Effects, Movement, Deployed-Unit Engagement & Wall Attacks
  for (let i = 0; i < state.enemies.length; i++) {
    const enemy = state.enemies[i];
    if (!enemy || enemy.hp <= 0) continue;

    // Tick Cryo slow timer
    if (enemy.slowRemainingMs > 0) {
      enemy.slowRemainingMs = Math.max(0, enemy.slowRemainingMs - dtMs);
      if (enemy.slowRemainingMs <= 0) enemy.slowFactor = 0;
    }

    // Tick Thermite / Napalm burn DoT
    if (enemy.burnRemainingMs > 0 && enemy.burnDps > 0) {
      enemy.burnRemainingMs = Math.max(0, enemy.burnRemainingMs - dtMs);
      const burnTick = enemy.burnDps * dtSec;
      enemy.hp -= burnTick;
      state.stats.totalDamageDealt += Math.round(burnTick);
      if (enemy.hp <= 0) {
        handleEnemyKill(state, enemy, events);
        continue;
      }
      if (enemy.burnRemainingMs <= 0) enemy.burnDps = 0;
    }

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

    const effectiveSpeed = enemy.speed * (1 - Math.min(0.9, enemy.slowFactor));
    const targetY = WALL_Y - enemy.radius;
    if (enemy.y < targetY) {
      enemy.y += effectiveSpeed * dtSec;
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
    state.mainTower.currentCooldownMs -= dtMs;
  }
  const wantsMainFire = state.aim.isAiming || state.aim.alwaysAutoFire;
  if (wantsMainFire && state.mainTower.currentCooldownMs <= 0) {
    let burstsThisTick = 0;
    while (state.mainTower.currentCooldownMs <= 0 && burstsThisTick < 4) {
      state.mainTower.currentCooldownMs += state.mainTower.cooldownMs;
      burstsThisTick += 1;
      state.mainShotCounter += 1;

      const triggerArcThisShot =
        chainArcInterval > 0 && state.mainShotCounter % chainArcInterval === 0;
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
          bouncesRemaining: ricochetRank,
          hitEnemyIds: [],
          applyBurnPctPerSec: isCrit && thermiteBurnPct > 0 ? thermiteBurnPct : undefined,
          triggerChainArc: triggerArcThisShot && i === Math.floor(shotCount / 2),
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

  // 5. Specialized Wall Automaton Units (6 Slots + Branching Evolutions)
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
          slot.shotsFiredCount += 1;

          const pSpeed = archetype.projectileSpeed;
          const evo = slot.evolution;
          const boltOffsets = evo === 'twin_salvo' ? [-5, 5] : [0];
          const perpX = -Math.sin(slot.angleRad);
          const perpY = Math.cos(slot.angleRad);

          const extraPierce =
            evo === 'rail_piercer' ? 3 : evo === 'du_rounds' ? 2 : 0;
          const armorPen =
            evo === 'rail_piercer'
              ? 0.9
              : evo === 'du_rounds'
                ? 0.75
                : archetype.armorPenetration;

          for (let b = 0; b < boltOffsets.length; b++) {
            const lat = boltOffsets[b]!;
            const muzzleX = slot.x + Math.cos(slot.angleRad) * 14 + perpX * lat;
            const muzzleY = slot.y + Math.sin(slot.angleRad) * 14 + perpY * lat;

            state.projectiles.push({
              id: `p_${state.nextEntityId++}`,
              x: muzzleX,
              y: muzzleY,
              prevX: slot.x + perpX * lat,
              prevY: slot.y + perpY * lat,
              vx: Math.cos(slot.angleRad) * pSpeed,
              vy: Math.sin(slot.angleRad) * pSpeed,
              radius: archetype.projectileRadius,
              damage: slot.damage,
              isCritical: false,
              pierceRemaining: archetype.pierceCount + extraPierce,
              bouncesRemaining: evo === 'ricochet_carbine' ? 1 : 0,
              hitEnemyIds: [],
              splashRadius: slot.splashRadius > 0 ? slot.splashRadius : undefined,
              armorPenetration: armorPen > 0 ? armorPen : undefined,
              applySlowFactor:
                evo === 'cryo_suppressor'
                  ? 0.35
                  : evo === 'suppressing_shock'
                    ? 0.3
                    : undefined,
              applyArmorShred: evo === 'suppressing_shock' ? 0.15 : undefined,
              applyBurnPctPerSec: evo === 'inferno_wave' ? 0.06 : undefined,
              spawnClusterCount: evo === 'cluster_bomblets' ? 3 : undefined,
              spawnNapalmZone: evo === 'napalm_mortar' ? true : undefined,
              triggerChainArc:
                evo === 'arc_vulcan' && slot.shotsFiredCount % 4 === 0 ? true : undefined,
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
    } else if (slot.currentCooldownMs < 0) {
      slot.currentCooldownMs = 0;
    }
  }

  // 6. Deployed Mid-Field Orbital Drop Units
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
          bouncesRemaining: 0,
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

  // 7. Projectile Flight, Swept Hit, Ricochet, Cluster Bomblets, Napalm & Chain Arc
  const liveProjectiles: ProjectileEntity[] = [];
  const spawnedSubProjectiles: ProjectileEntity[] = [];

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

    // 7a. Check projectile hits against Shootable Enemy Stratagem Beacons first
    for (let bIdx = 0; bIdx < state.enemyBeacons.length; bIdx++) {
      const beacon = state.enemyBeacons[bIdx];
      if (!beacon || beacon.hp <= 0) continue;
      if (p.hitEnemyIds.includes(beacon.id)) continue;

      const hitRadius = p.radius + beacon.radius;
      const distSq = distPointToSegmentSq(
        beacon.x,
        beacon.y,
        p.prevX,
        p.prevY,
        p.x,
        p.y,
      );
      if (distSq <= hitRadius * hitRadius) {
        const illuminated = isPointInDetectorBeam(
          beacon.x,
          beacon.y,
          state.detectorAngleRad,
        );
        const bonusCrit =
          !p.isCritical && illuminated && rng() < DETECTOR_CRIT_BONUS;
        const dmg = bonusCrit
          ? Math.round(p.damage * state.mainTower.critMultiplier)
          : p.damage;
        beacon.hp -= dmg;
        state.stats.totalDamageDealt += dmg;
        p.hitEnemyIds.push(beacon.id);
        events.push({
          type: 'ENEMY_HIT',
          enemyId: beacon.id,
          x: beacon.x,
          y: beacon.y,
          damage: dmg,
          isCrit: p.isCritical || bonusCrit,
        });
        if (beacon.hp <= 0) {
          const bounty = Math.max(
            1,
            Math.round(beacon.scrapBounty * (1 + salvageRank * 0.18)),
          );
          state.scrap += bounty;
          state.wave.scrapEarnedThisWave += bounty;
          state.stats.lifetimeScrapEarned += bounty;
          state.stratagemCharge = Math.min(
            STRATAGEM_MAX_CHARGE,
            state.stratagemCharge + 18,
          );
          events.push({
            type: 'BEACON_DESTROYED',
            beaconId: beacon.id,
            beaconType: beacon.beaconType,
            x: beacon.x,
            y: beacon.y,
            scrap: bounty,
          });
        }
        if (p.pierceRemaining > 0) {
          p.pierceRemaining -= 1;
        } else {
          projectileConsumed = true;
          break;
        }
      }
    }

    if (projectileConsumed) {
      continue;
    }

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
                splashTarget.armorShred,
              );
              splashTarget.hp -= splashDmg;
              state.stats.totalDamageDealt += splashDmg;
              applyProjectileStatusEffects(splashTarget, p, globalCryoSlow);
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

          // Napalm Mortar evolution spawns burning ground pool
          if (p.spawnNapalmZone) {
            if (state.hazardZones.length >= 6) {
              state.hazardZones.shift();
            }
            state.hazardZones.push({
              id: `z_${state.nextEntityId++}`,
              x: enemy.x,
              y: Math.min(WALL_Y - 12, enemy.y),
              radius: Math.max(34, Math.round(p.splashRadius * 0.85)),
              dps: Math.max(8, Math.round(p.damage * 0.55)),
              remainingMs: 4500,
              maxDurationMs: 4500,
              tickAccumulatorMs: 0,
            });
          }

          // Cluster Bomblets evolution splits into 3 mini grenades
          if (p.spawnClusterCount && p.spawnClusterCount > 0) {
            const bombletDmg = Math.max(4, Math.round(p.damage * 0.45));
            for (let c = 0; c < p.spawnClusterCount; c++) {
              const angle = (c / p.spawnClusterCount) * Math.PI * 2 + 0.5;
              const speed = 150;
              spawnedSubProjectiles.push({
                id: `p_${state.nextEntityId++}`,
                x: enemy.x + Math.cos(angle) * 14,
                y: enemy.y + Math.sin(angle) * 14,
                prevX: enemy.x,
                prevY: enemy.y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                radius: 3.5,
                damage: bombletDmg,
                isCritical: false,
                pierceRemaining: 0,
                bouncesRemaining: 0,
                hitEnemyIds: [enemy.id],
                splashRadius: 28,
                source: 'turret',
                sourceUnitType: 'grenadier',
              });
            }
          }

          projectileConsumed = true;
          break;
        } else {
          // Detector Tower spotlight grants +25% bonus crit chance on illuminated targets!
          const illuminated = isPointInDetectorBeam(
            enemy.x,
            enemy.y,
            state.detectorAngleRad,
          );
          const bonusCrit =
            !p.isCritical && illuminated && rng() < DETECTOR_CRIT_BONUS;
          const isEffectiveCrit = p.isCritical || bonusCrit;
          const rawShotDamage = bonusCrit
            ? Math.round(p.damage * state.mainTower.critMultiplier)
            : p.damage;
          const mitigatedDmg = computeMitigatedDamage(
            rawShotDamage,
            enemy.armor,
            p.armorPenetration,
            enemy.armorShred,
          );
          enemy.hp -= mitigatedDmg;
          state.stats.totalDamageDealt += mitigatedDmg;
          p.hitEnemyIds.push(enemy.id);
          applyProjectileStatusEffects(enemy, p, globalCryoSlow);
          events.push({
            type: 'ENEMY_HIT',
            enemyId: enemy.id,
            x: enemy.x,
            y: enemy.y,
            damage: mitigatedDmg,
            isCrit: isEffectiveCrit,
          });

          if (p.triggerChainArc) {
            triggerChainArcLightning(state, enemy, p.damage, events);
          }

          if (enemy.hp <= 0) {
            handleEnemyKill(state, enemy, events);
          }

          if (p.pierceRemaining > 0) {
            p.pierceRemaining -= 1;
          } else if (p.bouncesRemaining > 0) {
            // Ricochet to nearest living unhit enemy within 165px
            let nextTarget: EnemyEntity | null = null;
            let bestBounceDistSq = 165 * 165;
            for (let bIdx = 0; bIdx < state.enemies.length; bIdx++) {
              const cand = state.enemies[bIdx];
              if (!cand || cand.hp <= 0 || p.hitEnemyIds.includes(cand.id)) continue;
              const bdx = cand.x - enemy.x;
              const bdy = cand.y - enemy.y;
              const bdSq = bdx * bdx + bdy * bdy;
              if (bdSq <= bestBounceDistSq) {
                bestBounceDistSq = bdSq;
                nextTarget = cand;
              }
            }
            if (nextTarget) {
              const speed = Math.hypot(p.vx, p.vy);
              const bounceAngle = Math.atan2(
                nextTarget.y - enemy.y,
                nextTarget.x - enemy.x,
              );
              p.x = enemy.x;
              p.y = enemy.y;
              p.prevX = enemy.x;
              p.prevY = enemy.y;
              p.vx = Math.cos(bounceAngle) * speed;
              p.vy = Math.sin(bounceAngle) * speed;
              p.damage = Math.max(1, Math.round(p.damage * 0.7));
              p.bouncesRemaining -= 1;
              break;
            } else {
              projectileConsumed = true;
              break;
            }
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

  state.projectiles = [...liveProjectiles, ...spawnedSubProjectiles];
  state.enemies = state.enemies.filter((e) => e.hp > 0);
  state.enemyBeacons = state.enemyBeacons.filter((b) => b.hp > 0);

  // 8. Wave Victory / Stage Completion & Boss Milestone Directive Check
  if (
    state.wave.spawnQueue.length === 0 &&
    state.enemies.length === 0 &&
    state.enemyBeacons.length === 0 &&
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

    if (
      state.pendingDirectiveChoices === null &&
      getUnclaimedDirectiveCount(state.wave.highestWave, state.directivesClaimedCount) > 0
    ) {
      state.pendingDirectiveChoices = getAvailableDirectiveChoices(
        state.directives,
        state.directivesClaimedCount,
      );
    }

    events.push({
      type: 'WAVE_CLEARED',
      wave: state.wave.currentWave,
      bonusScrap: waveClearBonus,
    });
  }

  return { state, events };
}
