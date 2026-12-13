import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  DETECTOR_HALF_CONE_RAD,
  getPlanetSectorForWave,
  MAIN_TOWER_MUZZLE_Y,
  MAIN_TOWER_X,
  MAIN_TOWER_Y,
  WALL_Y,
} from '../engine/config';
import { isPointInDetectorBeam } from '../engine/selectors';
import type {
  DeployedUnitEntity,
  EnemyBeaconEntity,
  EnemyEntity,
  GameEvent,
  GameState,
  HazardZoneEntity,
  PlanetSectorId,
  ProjectileEntity,
  TurretSlotState,
} from '../engine/types';
import { ParticlePool } from './particlePool';

interface WeatherMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
}

const WEATHER_MOTE_COUNT = 34;

export interface CanvasViewportTransform {
  cssWidth: number;
  cssHeight: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  dpr: number;
}

export class CanvasRenderer {
  private readonly particles = new ParticlePool();
  private readonly backdropCache = new Map<
    PlanetSectorId,
    OffscreenCanvas | HTMLCanvasElement
  >();
  private readonly weatherMotes: WeatherMote[];
  private animTimeSec = 0;

  constructor() {
    this.weatherMotes = Array.from({ length: WEATHER_MOTE_COUNT }, (_, i) => ({
      x: ((i * 73) % ARENA_WIDTH) + 5,
      y: ((i * 97) % WALL_Y) + 5,
      vx: -14 - (i % 5) * 6,
      vy: 18 + (i % 4) * 12,
      size: 1.4 + (i % 3) * 0.7,
      alpha: 0.16 + (i % 4) * 0.08,
    }));
  }

  public ingestEvents(events: readonly GameEvent[]): void {
    this.particles.ingestEvents(events);
  }

  public clearEffects(): void {
    this.particles.clear();
  }

  public updateEffects(dtSec: number): void {
    const safeDt = Math.min(dtSec, 0.05);
    this.animTimeSec += safeDt;
    this.particles.update(safeDt);

    for (let i = 0; i < this.weatherMotes.length; i++) {
      const m = this.weatherMotes[i]!;
      m.x += m.vx * safeDt;
      m.y += m.vy * safeDt;
      if (m.x < -8) m.x = ARENA_WIDTH + 6;
      if (m.x > ARENA_WIDTH + 8) m.x = -6;
      if (m.y > WALL_Y + 4) m.y = -6;
      if (m.y < -8) m.y = WALL_Y;
    }
  }

  public computeTransform(
    cssWidth: number,
    cssHeight: number,
    dpr: number,
  ): CanvasViewportTransform {
    const safeW = Math.max(1, cssWidth);
    const safeH = Math.max(1, cssHeight);
    const scale = Math.min(safeW / ARENA_WIDTH, safeH / ARENA_HEIGHT);
    const offsetX = (safeW - ARENA_WIDTH * scale) * 0.5;
    const offsetY = (safeH - ARENA_HEIGHT * scale) * 0.5;
    return { cssWidth: safeW, cssHeight: safeH, scale, offsetX, offsetY, dpr };
  }

  public render(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    transform: CanvasViewportTransform,
  ): void {
    const { cssWidth, cssHeight, scale, offsetX, offsetY, dpr } = transform;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#090F1E';
    ctx.fillRect(0, 0, cssWidth, cssHeight);

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    ctx.beginPath();
    ctx.rect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
    ctx.clip();

    // 1. Cached Planet Sector Warfront backdrop & Fabricator Wall base
    const sector = getPlanetSectorForWave(state.wave.currentWave);
    const backdrop = this.getOrCreateBackdrop(sector.id);
    ctx.drawImage(backdrop, 0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    // 1.5 Persistent fading battle scars & shell craters on terrain
    this.particles.renderGroundEffects(ctx);

    // 2. Wall integrity glow, pulsing furnace vents & damage flash overlay
    this.drawWallStatusOverlay(ctx, state);

    // 2.5 Sweeping Automaton Detector Tower crimson spotlight cone
    this.drawDetectorSpotlight(ctx, state);

    // 3. Subtle turret range indicators during prep / pause / wave_clear
    if (state.phase !== 'playing') {
      this.drawTurretRangeRings(ctx, state);
    }

    // 4. Aim ballistic reticle line from bunker muzzle (covers full wall face!)
    this.drawAimReticle(ctx, state);

    // 4.5 Burning Napalm Hazard Zones on the battlefield
    for (let i = 0; i < state.hazardZones.length; i++) {
      const zone = state.hazardZones[i];
      if (zone) {
        this.drawHazardZone(ctx, zone);
      }
    }

    // 5. Deployed mid-field Orbital Drop units
    for (let i = 0; i < state.deployedUnits.length; i++) {
      const unit = state.deployedUnits[i];
      if (unit) {
        this.drawDeployedUnit(ctx, unit);
      }
    }

    // 5.5 Shootable Human Stratagem Beacons (Hellpods & Eagle Airstrikes)
    for (let i = 0; i < state.enemyBeacons.length; i++) {
      const beacon = state.enemyBeacons[i];
      if (beacon) {
        this.drawEnemyBeacon(ctx, beacon);
      }
    }

    // 6. Enemies (with Detector lock-on & status rings)
    for (let i = 0; i < state.enemies.length; i++) {
      const enemy = state.enemies[i];
      if (enemy) {
        this.drawEnemy(ctx, enemy, state.detectorAngleRad);
      }
    }

    // 7. Projectiles
    for (let i = 0; i < state.projectiles.length; i++) {
      const proj = state.projectiles[i];
      if (proj) {
        this.drawProjectile(ctx, proj);
      }
    }

    // 8. Six Specialized Automaton Wall Unit Slots
    for (let i = 0; i < state.turretSlots.length; i++) {
      const slot = state.turretSlots[i];
      if (slot) {
        this.drawTurretSlot(ctx, slot);
      }
    }

    // 9. Central Automaton Grunt Bunker
    this.drawMainTower(ctx, state);

    // 9.5 Ambient planet weather motes (ash / snow / embers)
    this.drawWeather(ctx, sector.weatherKind);

    // 10. Object-pooled particles, dropships, drop beams, shockwaves & numbers
    this.particles.render(ctx);

    ctx.restore();
  }

  private getOrCreateBackdrop(
    sectorId: PlanetSectorId,
  ): OffscreenCanvas | HTMLCanvasElement {
    const cached = this.backdropCache.get(sectorId);
    if (cached) return cached;

    let surface: OffscreenCanvas | HTMLCanvasElement;
    if (typeof OffscreenCanvas !== 'undefined') {
      surface = new OffscreenCanvas(ARENA_WIDTH, ARENA_HEIGHT);
    } else {
      const el = document.createElement('canvas');
      el.width = ARENA_WIDTH;
      el.height = ARENA_HEIGHT;
      surface = el;
    }

    const bctx = surface.getContext('2d') as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    if (!bctx) {
      this.backdropCache.set(sectorId, surface);
      return surface;
    }

    // Sector-specific grimdark warfront terrain palette
    const bgGrad = bctx.createLinearGradient(0, 0, 0, ARENA_HEIGHT);
    if (sectorId === 'cyberstan_forge') {
      bgGrad.addColorStop(0, '#0A0E14');
      bgGrad.addColorStop(0.75, '#121A24');
      bgGrad.addColorStop(1, '#1A222D');
    } else if (sectorId === 'menkent_scorched') {
      bgGrad.addColorStop(0, '#14090A');
      bgGrad.addColorStop(0.75, '#1D1010');
      bgGrad.addColorStop(1, '#261414');
    } else {
      // Creek Twilight
      bgGrad.addColorStop(0, '#080B13');
      bgGrad.addColorStop(0.75, '#0E121E');
      bgGrad.addColorStop(1, '#141724');
    }
    bctx.fillStyle = bgGrad;
    bctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    // Organic warfront craters & rocky contours
    bctx.fillStyle =
      sectorId === 'menkent_scorched'
        ? 'rgba(239, 68, 68, 0.06)'
        : sectorId === 'cyberstan_forge'
          ? 'rgba(148, 163, 184, 0.06)'
          : 'rgba(15, 23, 42, 0.55)';
    for (const [cx, cy, r] of [
      [74, 142, 34],
      [318, 210, 42],
      [154, 348, 28],
      [278, 468, 36],
      [88, 512, 26],
    ] as const) {
      bctx.beginPath();
      bctx.arc(cx, cy, r, 0, Math.PI * 2);
      bctx.fill();
    }

    // Menkent volcanic magma cracks
    if (sectorId === 'menkent_scorched') {
      bctx.strokeStyle = 'rgba(249, 115, 22, 0.24)';
      bctx.lineWidth = 2;
      bctx.beginPath();
      bctx.moveTo(42, 180);
      bctx.lineTo(95, 225);
      bctx.lineTo(132, 212);
      bctx.moveTo(340, 320);
      bctx.lineTo(286, 368);
      bctx.lineTo(255, 392);
      bctx.stroke();
    }

    // Subtle tactical radar grid
    bctx.strokeStyle =
      sectorId === 'menkent_scorched'
        ? 'rgba(248, 113, 113, 0.055)'
        : 'rgba(148, 163, 184, 0.048)';
    bctx.lineWidth = 1;
    for (let x = 40; x < ARENA_WIDTH; x += 40) {
      bctx.beginPath();
      bctx.moveTo(x, 0);
      bctx.lineTo(x, WALL_Y);
      bctx.stroke();
    }
    for (let y = 40; y < WALL_Y; y += 40) {
      bctx.beginPath();
      bctx.moveTo(0, y);
      bctx.lineTo(ARENA_WIDTH, y);
      bctx.stroke();
    }

    // Range reference arcs from Central Grunt Bunker
    bctx.strokeStyle = 'rgba(239, 68, 68, 0.07)';
    bctx.setLineDash([4, 6]);
    for (const r of [190, 340, 490]) {
      bctx.beginPath();
      bctx.arc(MAIN_TOWER_X, MAIN_TOWER_MUZZLE_Y, r, Math.PI, Math.PI * 2);
      bctx.stroke();
    }
    bctx.setLineDash([]);

    // Top assault perimeter hazard strip
    bctx.fillStyle = 'rgba(225, 29, 72, 0.16)';
    bctx.fillRect(0, 0, ARENA_WIDTH, 16);
    bctx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
    bctx.beginPath();
    bctx.moveTo(0, 16);
    bctx.lineTo(ARENA_WIDTH, 16);
    bctx.stroke();

    // Brutalist Automaton Fabricator Wall fortification (y = 608..720)
    const wallGrad = bctx.createLinearGradient(0, WALL_Y, 0, ARENA_HEIGHT);
    wallGrad.addColorStop(0, '#272B33');
    wallGrad.addColorStop(0.28, '#171A21');
    wallGrad.addColorStop(1, '#0B0D12');
    bctx.fillStyle = wallGrad;
    bctx.fillRect(0, WALL_Y, ARENA_WIDTH, ARENA_HEIGHT - WALL_Y);

    // Diagonal hazard chevron trim along wall battlement
    bctx.fillStyle = '#3B4252';
    bctx.fillRect(0, WALL_Y - 5, ARENA_WIDTH, 9);
    bctx.fillStyle = 'rgba(245, 158, 11, 0.28)';
    for (let x = -10; x < ARENA_WIDTH; x += 22) {
      bctx.beginPath();
      bctx.moveTo(x, WALL_Y + 4);
      bctx.lineTo(x + 8, WALL_Y - 5);
      bctx.lineTo(x + 15, WALL_Y - 5);
      bctx.lineTo(x + 7, WALL_Y + 4);
      bctx.closePath();
      bctx.fill();
    }

    // Armor seam ribs
    bctx.strokeStyle = '#090A0E';
    bctx.lineWidth = 2;
    for (let x = 20; x < ARENA_WIDTH; x += 40) {
      bctx.beginPath();
      bctx.moveTo(x, WALL_Y + 4);
      bctx.lineTo(x, ARENA_HEIGHT);
      bctx.stroke();
    }

    // Glowing Fabricator Wall furnace exhaust vents (flanking bunker)
    for (const vx of [66, 122, 278, 334]) {
      bctx.fillStyle = '#090A0E';
      bctx.fillRect(vx - 12, WALL_Y + 54, 24, 14);
      bctx.fillStyle = 'rgba(249, 115, 22, 0.65)';
      bctx.fillRect(vx - 9, WALL_Y + 57, 18, 3);
      bctx.fillRect(vx - 9, WALL_Y + 62, 18, 3);
    }

    // Elevated central Automaton bunker & Detector Tower base
    bctx.fillStyle = '#0C0E14';
    bctx.strokeStyle = '#525B6B';
    bctx.lineWidth = 2;
    bctx.beginPath();
    bctx.roundRect(MAIN_TOWER_X - 30, WALL_Y + 12, 60, 62, 4);
    bctx.fill();
    bctx.stroke();

    const label =
      sectorId === 'cyberstan_forge'
        ? 'CYBERSTAN FORGE // FABRICATOR WALL'
        : sectorId === 'menkent_scorched'
          ? 'MENKENT HELLSCAPE // FABRICATOR WALL'
          : 'CREEK TWILIGHT // FABRICATOR WALL';
    bctx.fillStyle = 'rgba(239, 68, 68, 0.28)';
    bctx.font = '700 8px ui-monospace, SFMono-Regular, Menlo, monospace';
    bctx.textAlign = 'center';
    bctx.fillText(label, ARENA_WIDTH / 2, ARENA_HEIGHT - 12);

    this.backdropCache.set(sectorId, surface);
    return surface;
  }

  private drawDetectorSpotlight(ctx: CanvasRenderingContext2D, state: GameState): void {
    const ox = MAIN_TOWER_X;
    const oy = MAIN_TOWER_MUZZLE_Y;
    const beamLen = 580;
    const startA = state.detectorAngleRad - DETECTOR_HALF_CONE_RAD;
    const endA = state.detectorAngleRad + DETECTOR_HALF_CONE_RAD;

    ctx.save();
    const grad = ctx.createRadialGradient(ox, oy, 18, ox, oy, beamLen);
    grad.addColorStop(0, 'rgba(255, 46, 76, 0.22)');
    grad.addColorStop(0.55, 'rgba(239, 68, 68, 0.08)');
    grad.addColorStop(1, 'rgba(239, 68, 68, 0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.arc(ox, oy, beamLen, startA, endA);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 46, 76, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + Math.cos(startA) * beamLen, oy + Math.sin(startA) * beamLen);
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + Math.cos(endA) * beamLen, oy + Math.sin(endA) * beamLen);
    ctx.stroke();
    ctx.restore();
  }

  private drawWeather(
    ctx: CanvasRenderingContext2D,
    kind: 'ash' | 'snow' | 'embers',
  ): void {
    ctx.save();
    for (let i = 0; i < this.weatherMotes.length; i++) {
      const m = this.weatherMotes[i]!;
      ctx.globalAlpha = m.alpha;
      if (kind === 'snow') {
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(m.x - 4, m.y + 6);
        ctx.stroke();
      } else if (kind === 'embers') {
        ctx.fillStyle = i % 2 === 0 ? '#F97316' : '#FACC15';
        ctx.fillRect(m.x, WALL_Y - m.y, m.size, m.size);
      } else {
        ctx.fillStyle = i % 3 === 0 ? '#F87171' : '#94A3B8';
        ctx.fillRect(m.x, m.y, m.size, m.size);
      }
    }
    ctx.restore();
  }

  private drawWallStatusOverlay(ctx: CanvasRenderingContext2D, state: GameState): void {
    const hpRatio = state.wall.maxHp > 0 ? state.wall.hp / state.wall.maxHp : 0;
    const statusColor =
      hpRatio > 0.5 ? '#EF4444' : hpRatio > 0.25 ? '#F59E0B' : '#FF2E4C';

    ctx.save();
    ctx.strokeStyle = statusColor;
    ctx.globalAlpha = 0.55 + Math.sin(this.animTimeSec * 4) * 0.15;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, WALL_Y - 4);
    ctx.lineTo(ARENA_WIDTH, WALL_Y - 4);
    ctx.stroke();

    const flash = this.particles.getWallFlashIntensity();
    if (flash > 0.01) {
      ctx.fillStyle = `rgba(239, 68, 68, ${flash * 0.42})`;
      ctx.fillRect(0, WALL_Y - 10, ARENA_WIDTH, 28);
    }
    ctx.restore();
  }

  private drawTurretRangeRings(ctx: CanvasRenderingContext2D, state: GameState): void {
    ctx.save();
    ctx.setLineDash([3, 5]);
    ctx.lineWidth = 1;
    for (let i = 0; i < state.turretSlots.length; i++) {
      const slot = state.turretSlots[i];
      if (!slot || !slot.isUnlocked) continue;
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.14)';
      ctx.beginPath();
      ctx.arc(slot.x, slot.y, slot.range, Math.PI, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawAimReticle(ctx: CanvasRenderingContext2D, state: GameState): void {
    const originX = MAIN_TOWER_X;
    const originY = MAIN_TOWER_MUZZLE_Y;
    const dirX = Math.cos(state.aim.aimAngleRad);
    const dirY = Math.sin(state.aim.aimAngleRad);

    let maxDist = 800;
    if (dirX > 0.0001) {
      maxDist = Math.min(maxDist, (ARENA_WIDTH - originX) / dirX);
    } else if (dirX < -0.0001) {
      maxDist = Math.min(maxDist, -originX / dirX);
    }
    if (dirY < -0.0001) {
      maxDist = Math.min(maxDist, -originY / dirY);
    }

    // Raycast against nearest intersected enemy or shootable Stratagem Beacon
    let hitEnemy = false;
    const targets: Array<{ x: number; y: number; radius: number }> = [
      ...state.enemies.filter((e) => e.hp > 0),
      ...state.enemyBeacons.filter((b) => b.hp > 0),
    ];
    for (let i = 0; i < targets.length; i++) {
      const e = targets[i]!;
      const toEx = e.x - originX;
      const toEy = e.y - originY;
      const proj = toEx * dirX + toEy * dirY;
      if (proj <= 0 || proj >= maxDist) continue;
      const perpSq = toEx * toEx + toEy * toEy - proj * proj;
      const hitR = e.radius + 4.5;
      if (perpSq <= hitR * hitR) {
        const hitDist = Math.max(0, proj - Math.sqrt(Math.max(0, hitR * hitR - perpSq)));
        if (hitDist < maxDist) {
          maxDist = hitDist;
          hitEnemy = true;
        }
      }
    }

    const endX = originX + dirX * maxDist;
    const endY = originY + dirY * maxDist;
    const activeAim = state.aim.isAiming || state.aim.alwaysAutoFire;

    ctx.save();
    ctx.strokeStyle = activeAim
      ? 'rgba(255, 46, 76, 0.58)'
      : 'rgba(239, 68, 68, 0.25)';
    ctx.lineWidth = activeAim ? 1.6 : 1.1;
    ctx.setLineDash([5, 6]);
    ctx.lineDashOffset = -this.animTimeSec * 48;
    ctx.beginPath();
    ctx.moveTo(originX + dirX * 16, originY + dirY * 16);
    ctx.lineTo(endX, endY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = hitEnemy ? '#FACC15' : '#FF2E4C';
    ctx.globalAlpha = activeAim ? 0.92 : 0.45;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(endX, endY, hitEnemy ? 7 : 4.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawMainTower(ctx: CanvasRenderingContext2D, state: GameState): void {
    const x = MAIN_TOWER_X;
    const y = MAIN_TOWER_Y;

    ctx.save();
    ctx.translate(x, y);

    // Fortified bunker pedestal
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 21, Math.PI, Math.PI * 2);
    ctx.lineTo(21, 14);
    ctx.lineTo(-21, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rotating laser blaster mount at MAIN_TOWER_MUZZLE_Y (y - 12)
    ctx.save();
    ctx.translate(0, MAIN_TOWER_MUZZLE_Y - MAIN_TOWER_Y);
    ctx.rotate(state.aim.aimAngleRad);

    ctx.fillStyle = '#475569';
    ctx.fillRect(0, -4.5, 22, 9);
    ctx.fillStyle = '#94A3B8';
    ctx.fillRect(4, -2, 18, 4);
    ctx.fillStyle = '#FF2E4C';
    ctx.fillRect(20, -3, 5, 6);
    ctx.restore();

    // Automaton Grunt torso & visor
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-13, 5);
    ctx.lineTo(-15, -8);
    ctx.lineTo(-9, -17);
    ctx.lineTo(9, -17);
    ctx.lineTo(15, -8);
    ctx.lineTo(13, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FF2E4C';
    ctx.fillRect(-6, -12, 4, 3);
    ctx.fillRect(2, -12, 4, 3);

    if (state.aim.isAiming || state.aim.alwaysAutoFire) {
      ctx.strokeStyle = 'rgba(255, 46, 76, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, -6, 20, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawTurretSlot(ctx: CanvasRenderingContext2D, slot: TurretSlotState): void {
    ctx.save();
    ctx.translate(slot.x, slot.y);

    if (!slot.isUnlocked) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, 13.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fill();
      ctx.setLineDash([]);

      ctx.fillStyle = '#64748B';
      ctx.font = '700 7.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`S0${slot.slotIndex + 1}`, 0, 0);
      ctx.restore();
      return;
    }

    // Unlocked wall turret pad
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 14.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.rotate(slot.angleRad);

    switch (slot.unitType) {
      case 'scout_marauder': {
        ctx.fillStyle = '#475569';
        ctx.fillRect(-5, -6, 11, 12);
        ctx.fillStyle = '#94A3B8';
        ctx.fillRect(4, -4, 13, 2.5);
        ctx.fillRect(4, 1.5, 13, 2.5);
        ctx.fillStyle = '#FF2E4C';
        ctx.fillRect(15, -4, 3, 2.5);
        ctx.fillRect(15, 1.5, 3, 2.5);
        break;
      }
      case 'grenadier': {
        ctx.fillStyle = '#475569';
        ctx.fillRect(-5, -7, 14, 14);
        ctx.fillStyle = '#334155';
        ctx.fillRect(5, -5.5, 11, 11);
        ctx.fillStyle = '#F97316';
        ctx.fillRect(13, -3.5, 4.5, 7);
        ctx.fillStyle = '#FF2E4C';
        ctx.fillRect(-2, -2.5, 3.5, 5);
        break;
      }
      case 'heavy_devastator': {
        ctx.fillStyle = '#475569';
        ctx.fillRect(-6, -8, 13, 16);
        ctx.fillStyle = '#94A3B8';
        ctx.fillRect(5, -6.5, 14, 3.5);
        ctx.fillRect(5, 3, 14, 3.5);
        ctx.fillStyle = '#FF2E4C';
        ctx.fillRect(17, -6, 3.5, 2.5);
        ctx.fillRect(17, 3.5, 3.5, 2.5);
        break;
      }
      case 'rocket_devastator': {
        ctx.fillStyle = '#334155';
        ctx.fillRect(-7, -10, 14, 20);
        ctx.fillStyle = '#64748B';
        ctx.fillRect(3, -9, 10, 6);
        ctx.fillRect(3, 3, 10, 6);
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(12, -8, 4, 4);
        ctx.fillRect(12, 4, 4, 4);
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(0, -2, 5, 4);
        break;
      }
      case 'hulk_scorcher': {
        ctx.fillStyle = '#1E293B';
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#475569';
        ctx.fillRect(3, -6, 15, 12);
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(14, -4.5, 5, 9);
        ctx.fillStyle = '#FF2E4C';
        ctx.fillRect(-3, -3.5, 4.5, 7);
        break;
      }
      case 'shredder_autocannon': {
        // Quad-barrel rotary vulcan cannon
        ctx.fillStyle = '#334155';
        ctx.fillRect(-7, -9, 14, 18);
        ctx.fillStyle = '#CBD5E1';
        ctx.fillRect(5, -7, 15, 2);
        ctx.fillRect(5, -3, 16, 2);
        ctx.fillRect(5, 1, 16, 2);
        ctx.fillRect(5, 5, 15, 2);
        ctx.fillStyle = '#FF2E4C';
        ctx.fillRect(18, -6.5, 3, 13);
        break;
      }
    }

    ctx.restore();

    // Compact level badge below slot
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(-11, 13, 22, 9.5);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 0.9;
    ctx.strokeRect(-11, 13, 22, 9.5);
    ctx.fillStyle = '#E2E8F0';
    ctx.font = '700 7px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`L${slot.level}`, 0, 18);

    ctx.restore();
  }

  private drawDeployedUnit(ctx: CanvasRenderingContext2D, unit: DeployedUnitEntity): void {
    ctx.save();
    ctx.translate(unit.x, unit.y);

    // Subtle Automaton tactical aura ring
    ctx.strokeStyle =
      unit.unitType === 'factory_strider'
        ? 'rgba(255, 46, 76, 0.45)'
        : 'rgba(239, 68, 68, 0.3)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, unit.radius + 4, 0, Math.PI * 2);
    ctx.stroke();

    ctx.save();
    ctx.rotate(unit.angleRad);

    switch (unit.unitType) {
      case 'berserker_pod': {
        // Crimson assault Berserker with dual energized blades
        ctx.fillStyle = '#1E293B';
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, unit.radius - 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Twin glowing plasma chainsaws
        ctx.fillStyle = '#FF2E4C';
        ctx.fillRect(6, -12, 13, 4);
        ctx.fillRect(6, 8, 13, 4);
        ctx.fillStyle = '#FDE047';
        ctx.fillRect(-2, -4, 4, 8);
        break;
      }

      case 'hulk_juggernaut': {
        // Broad armored Hulk Juggernaut dreadnought
        ctx.fillStyle = '#1E293B';
        ctx.strokeStyle = '#F97316';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-16, -18, 32, 36, 6);
        ctx.fill();
        ctx.stroke();

        // Heavy arm cannons
        ctx.fillStyle = '#64748B';
        ctx.fillRect(8, -16, 17, 7);
        ctx.fillRect(8, 9, 17, 7);
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(21, -15, 5, 5);
        ctx.fillRect(21, 10, 5, 5);
        // Crimson optic core
        ctx.fillStyle = '#FF2E4C';
        ctx.fillRect(-3, -6, 7, 12);
        break;
      }

      case 'annihilator_tank': {
        // Heavy tracked chassis
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(-22, -20, 44, 9);
        ctx.fillRect(-22, 11, 44, 9);
        ctx.fillStyle = '#334155';
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 1.8;
        ctx.fillRect(-18, -13, 36, 26);
        ctx.strokeRect(-18, -13, 36, 26);

        // Long siege turret cannon
        ctx.fillStyle = '#475569';
        ctx.beginPath();
        ctx.arc(0, 0, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#CBD5E1';
        ctx.fillRect(6, -3.5, 24, 7);
        ctx.fillStyle = '#FF2E4C';
        ctx.fillRect(26, -3, 5, 6);
        break;
      }

      case 'factory_strider': {
        // Massive quad-legged Automaton titan walker!
        ctx.fillStyle = '#1E293B';
        ctx.strokeStyle = '#FF2E4C';
        ctx.lineWidth = 2.4;
        // Armored leg struts
        ctx.fillRect(-28, -28, 12, 10);
        ctx.fillRect(-28, 18, 12, 10);
        ctx.fillRect(14, -28, 12, 10);
        ctx.fillRect(14, 18, 12, 10);
        // Main dreadnought hull
        ctx.beginPath();
        ctx.roundRect(-24, -22, 48, 44, 7);
        ctx.fill();
        ctx.stroke();
        // Chin twin lasers
        ctx.fillStyle = '#94A3B8';
        ctx.fillRect(20, -12, 14, 4);
        ctx.fillRect(20, 8, 14, 4);
        // Dorsal heavy siege cannon
        ctx.fillStyle = '#475569';
        ctx.fillRect(-8, -6, 30, 12);
        ctx.fillStyle = '#FF2E4C';
        ctx.fillRect(20, -4, 9, 8);
        // Glowing red titan optic visor
        ctx.fillStyle = '#FF2E4C';
        ctx.fillRect(10, -14, 5, 28);
        break;
      }

      case 'strider_drone': {
        ctx.fillStyle = '#334155';
        ctx.strokeStyle = '#FF2E4C';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-7, -7);
        ctx.lineTo(-4, 0);
        ctx.lineTo(-7, 7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FF2E4C';
        ctx.fillRect(2, -2, 4, 4);
        break;
      }
    }

    ctx.restore();

    // Unit HP bar + lifetime bar above unit
    const barW = Math.max(24, unit.radius * 1.9);
    const hpRatio = Math.max(0, Math.min(1, unit.hp / unit.maxHp));
    const lifeRatio = Math.max(0, Math.min(1, unit.lifetimeRemainingMs / unit.maxLifetimeMs));
    const barY = -unit.radius - 11;

    ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
    ctx.fillRect(-barW / 2, barY, barW, 4);
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(-barW / 2, barY, barW * hpRatio, 4);

    ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
    ctx.fillRect(-barW / 2, barY + 5, barW, 2);
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(-barW / 2, barY + 5, barW * lifeRatio, 2);

    ctx.restore();
  }

  private drawEnemyBeacon(ctx: CanvasRenderingContext2D, b: EnemyBeaconEntity): void {
    const isEagle = b.beaconType === 'eagle_airstrike';
    const primary = isEagle ? '#FACC15' : '#38BDF8';
    const glowRgba = isEagle ? 'rgba(250, 204, 21, 0.25)' : 'rgba(56, 189, 248, 0.25)';
    const countdownRatio = Math.max(0, Math.min(1, b.countdownMs / b.maxCountdownMs));
    const pulse = 0.75 + Math.sin(this.animTimeSec * 12) * 0.25;

    ctx.save();

    // Eagle Airstrike horizontal strafing danger corridor
    if (isEagle) {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.1)';
      ctx.fillRect(0, b.y - 22, ARENA_WIDTH, 44);
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(0, b.y - 22);
      ctx.lineTo(ARENA_WIDTH, b.y - 22);
      ctx.moveTo(0, b.y + 22);
      ctx.lineTo(ARENA_WIDTH, b.y + 22);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Iconic vertical orbital light pillar shooting to the sky!
    ctx.fillStyle = glowRgba;
    ctx.fillRect(b.x - 6, 0, 12, b.y);
    ctx.fillStyle = primary;
    ctx.globalAlpha = 0.75 * pulse;
    ctx.fillRect(b.x - 1.8, 0, 3.6, b.y);
    ctx.globalAlpha = 1;

    // Shrinking countdown outer ring
    ctx.strokeStyle = primary;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(
      b.x,
      b.y,
      b.radius + 6,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * countdownRatio,
    );
    ctx.stroke();

    // Stratagem orb core
    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = primary;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius * 0.68, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.arc(b.x, b.y, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Overhead HP bar
    const hpRatio = Math.max(0, Math.min(1, b.hp / b.maxHp));
    const barW = 36;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.9)';
    ctx.fillRect(b.x - barW / 2, b.y - b.radius - 13, barW, 4);
    ctx.fillStyle = primary;
    ctx.fillRect(b.x - barW / 2, b.y - b.radius - 13, barW * hpRatio, 4);

    // Tactical countdown label
    ctx.font = '800 8.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#020617';
    const secs = (Math.max(0, b.countdownMs) / 1000).toFixed(1);
    const label = isEagle ? `EAGLE ${secs}s` : `POD ${secs}s`;
    ctx.fillText(label, b.x + 1, b.y + b.radius + 13);
    ctx.fillStyle = primary;
    ctx.fillText(label, b.x, b.y + b.radius + 12);

    ctx.restore();
  }

  private drawHazardZone(ctx: CanvasRenderingContext2D, zone: HazardZoneEntity): void {
    const lifeRatio = Math.max(0, Math.min(1, zone.remainingMs / zone.maxDurationMs));
    const pulse = 0.85 + Math.sin(this.animTimeSec * 10 + zone.x) * 0.15;

    ctx.save();
    ctx.globalAlpha = Math.min(0.65, lifeRatio * 0.9);
    const grad = ctx.createRadialGradient(
      zone.x,
      zone.y,
      4,
      zone.x,
      zone.y,
      zone.radius * pulse,
    );
    grad.addColorStop(0, 'rgba(250, 204, 21, 0.7)');
    grad.addColorStop(0.55, 'rgba(249, 115, 22, 0.45)');
    grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(zone.x, zone.y, zone.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(251, 146, 60, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(zone.x, zone.y, zone.radius * 0.92, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawEnemy(
    ctx: CanvasRenderingContext2D,
    enemy: EnemyEntity,
    detectorAngleRad: number,
  ): void {
    ctx.save();
    ctx.translate(enemy.x, enemy.y);

    switch (enemy.type) {
      case 'drop_trooper': {
        // Super-Earth shock trooper with iconic yellow cape flutter behind
        ctx.fillStyle = '#EAB308';
        ctx.beginPath();
        ctx.moveTo(-6, -4);
        ctx.lineTo(6, -4);
        ctx.lineTo(4, -enemy.radius - 5);
        ctx.lineTo(-4, -enemy.radius - 5);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#1E3A8A';
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(0, 0, enemy.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#38BDF8';
        ctx.fillRect(-5, 1, 10, 3.5);
        break;
      }

      case 'shield_breacher': {
        // Yellow cape behind heavy vanguard armor
        ctx.fillStyle = '#CA8A04';
        ctx.fillRect(-8, -enemy.radius - 3, 16, 6);

        ctx.fillStyle = '#1E293B';
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(-12, -12, 24, 22, 4);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, 2, enemy.radius + 1, 0.2 * Math.PI, 0.8 * Math.PI);
        ctx.stroke();

        ctx.fillStyle = '#BAE6FD';
        ctx.fillRect(-5, -4, 10, 4);
        break;
      }

      case 'exo_walker': {
        ctx.fillStyle = '#3F4F44';
        ctx.strokeStyle = '#A3E635';
        ctx.lineWidth = 1.6;
        ctx.fillRect(-20, -10, 8, 18);
        ctx.fillRect(12, -10, 8, 18);
        ctx.beginPath();
        ctx.moveTo(-13, -15);
        ctx.lineTo(13, -15);
        ctx.lineTo(16, 6);
        ctx.lineTo(9, 16);
        ctx.lineTo(-9, 16);
        ctx.lineTo(-16, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(-7, -3, 14, 5);
        break;
      }

      case 'orbital_commander': {
        const pulse = 0.7 + Math.sin(this.animTimeSec * 6) * 0.25;
        ctx.strokeStyle = `rgba(250, 204, 21, ${pulse})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, enemy.radius + 5, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#1E293B';
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(0, -enemy.radius);
        ctx.lineTo(enemy.radius, -8);
        ctx.lineTo(enemy.radius - 6, enemy.radius - 4);
        ctx.lineTo(0, enemy.radius + 2);
        ctx.lineTo(-(enemy.radius - 6), enemy.radius - 4);
        ctx.lineTo(-enemy.radius, -8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#38BDF8';
        ctx.fillRect(-12, -4, 24, 7);
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(-5, -14, 10, 6);
        break;
      }
    }

    // Detector Tower spotlight target-lock diamond (+25% crit bonus!)
    if (isPointInDetectorBeam(enemy.x, enemy.y, detectorAngleRad)) {
      const r = enemy.radius + 7;
      ctx.strokeStyle = '#FF2E4C';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r, 0);
      ctx.closePath();
      ctx.stroke();
    }

    const hpRatio = Math.max(0, Math.min(1, enemy.hp / enemy.maxHp));
    // Status effect rings (Cryo Chill & Thermite Burn)
    if (enemy.slowRemainingMs > 0) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, enemy.radius + 3, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (enemy.burnRemainingMs > 0) {
      ctx.strokeStyle = 'rgba(251, 146, 60, 0.9)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, enemy.radius + 5.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (hpRatio < 1 || enemy.type === 'orbital_commander') {
      const barW = enemy.type === 'orbital_commander' ? 56 : Math.max(20, enemy.radius * 1.9);
      const barH = enemy.type === 'orbital_commander' ? 5 : 3.5;
      const barY = -enemy.radius - 9;

      ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
      ctx.fillRect(-barW / 2, barY, barW, barH);
      ctx.fillStyle =
        enemy.type === 'orbital_commander'
          ? '#F59E0B'
          : hpRatio > 0.45
            ? '#22C55E'
            : '#EF4444';
      ctx.fillRect(-barW / 2, barY, barW * hpRatio, barH);
    }

    ctx.restore();
  }

  private drawProjectile(ctx: CanvasRenderingContext2D, p: ProjectileEntity): void {
    const angle = Math.atan2(p.vy, p.vx);

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(angle);

    if (p.source === 'main_tower') {
      ctx.fillStyle = p.isCritical ? 'rgba(250, 204, 21, 0.35)' : 'rgba(255, 46, 76, 0.35)';
      ctx.fillRect(-13, -4, 19, 8);
      ctx.fillStyle = p.isCritical ? '#FACC15' : '#FF2E4C';
      ctx.fillRect(-11, -2, 16, 4);
      ctx.fillStyle = '#FFF1F2';
      ctx.fillRect(-4, -1, 8, 2);
    } else if (
      p.sourceUnitType === 'grenadier' ||
      p.sourceDropType === 'annihilator_tank'
    ) {
      ctx.fillStyle = 'rgba(249, 115, 22, 0.35)';
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F97316';
      ctx.beginPath();
      ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.arc(0, 0, p.radius * 0.45, 0, Math.PI * 2);
      ctx.fill();
    } else if (
      p.sourceUnitType === 'rocket_devastator' ||
      p.sourceDropType === 'factory_strider'
    ) {
      ctx.fillStyle = '#F97316';
      ctx.fillRect(-12, -2, 6, 4);
      ctx.fillStyle = '#E2E8F0';
      ctx.fillRect(-6, -2.5, 11, 5);
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.moveTo(5, -2.5);
      ctx.lineTo(10, 0);
      ctx.lineTo(5, 2.5);
      ctx.closePath();
      ctx.fill();
    } else if (
      p.sourceUnitType === 'hulk_scorcher' ||
      p.sourceDropType === 'hulk_juggernaut'
    ) {
      ctx.fillStyle = 'rgba(250, 204, 21, 0.35)';
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FEF9C3';
      ctx.arc(1, 0, p.radius * 0.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#FF2E4C';
      ctx.fillRect(-9, -1.6, 14, 3.2);
      ctx.fillStyle = '#FECDD3';
      ctx.fillRect(-3, -0.8, 7, 1.6);
    }

    ctx.restore();
  }
}
