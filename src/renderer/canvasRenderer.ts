import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  MAIN_TOWER_X,
  MAIN_TOWER_Y,
  WALL_Y,
} from '../engine/config';
import type {
  EnemyEntity,
  GameEvent,
  GameState,
  ProjectileEntity,
  TurretSlotState,
} from '../engine/types';
import { ParticlePool } from './particlePool';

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
  private staticBackdrop: OffscreenCanvas | HTMLCanvasElement | null = null;
  private animTimeSec = 0;

  public ingestEvents(events: readonly GameEvent[]): void {
    this.particles.ingestEvents(events);
  }

  public clearEffects(): void {
    this.particles.clear();
  }

  public updateEffects(dtSec: number): void {
    this.animTimeSec += Math.min(dtSec, 0.05);
    this.particles.update(dtSec);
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

    // Clear full backing buffer
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#090F1E';
    ctx.fillRect(0, 0, cssWidth, cssHeight);

    // Apply arena transform + decaying screen shake
    const shake = this.particles.getScreenShakeIntensity();
    const shakeX = shake > 0.1 ? (Math.random() - 0.5) * shake : 0;
    const shakeY = shake > 0.1 ? (Math.random() - 0.5) * shake : 0;

    ctx.save();
    ctx.translate(offsetX + shakeX * scale, offsetY + shakeY * scale);
    ctx.scale(scale, scale);

    // Clip cleanly to the logical 400x720 arena
    ctx.beginPath();
    ctx.rect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
    ctx.clip();

    // 1. Cached static battlefield & Fabricator Wall base
    const backdrop = this.getOrCreateBackdrop();
    ctx.drawImage(backdrop, 0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    // 2. Wall integrity glow & damage flash overlay
    this.drawWallStatusOverlay(ctx, state);

    // 3. Subtle turret range indicators during prep / pause / wave_clear
    if (state.phase !== 'playing') {
      this.drawTurretRangeRings(ctx, state);
    }

    // 4. Aim ballistic reticle line
    this.drawAimReticle(ctx, state);

    // 5. Enemies
    for (let i = 0; i < state.enemies.length; i++) {
      const enemy = state.enemies[i];
      if (enemy) {
        this.drawEnemy(ctx, enemy);
      }
    }

    // 6. Projectiles
    for (let i = 0; i < state.projectiles.length; i++) {
      const proj = state.projectiles[i];
      if (proj) {
        this.drawProjectile(ctx, proj);
      }
    }

    // 7. Four Specialized Automaton Unit Slots
    for (let i = 0; i < state.turretSlots.length; i++) {
      const slot = state.turretSlots[i];
      if (slot) {
        this.drawTurretSlot(ctx, slot);
      }
    }

    // 8. Central Automaton Grunt
    this.drawMainTower(ctx, state);

    // 9. Object-pooled particles, shockwaves, and floating numbers
    this.particles.render(ctx);

    ctx.restore();
  }

  private getOrCreateBackdrop(): OffscreenCanvas | HTMLCanvasElement {
    if (this.staticBackdrop) return this.staticBackdrop;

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
      this.staticBackdrop = surface;
      return surface;
    }

    // Battlefield dark slate gradient
    const bgGrad = bctx.createLinearGradient(0, 0, 0, ARENA_HEIGHT);
    bgGrad.addColorStop(0, '#0B1324');
    bgGrad.addColorStop(0.75, '#0F172A');
    bgGrad.addColorStop(1, '#131C2E');
    bctx.fillStyle = bgGrad;
    bctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    // Tactical grid lines
    bctx.strokeStyle = 'rgba(148, 163, 184, 0.065)';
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

    // Range reference arcs from Central Grunt
    bctx.strokeStyle = 'rgba(239, 68, 68, 0.07)';
    bctx.setLineDash([4, 6]);
    for (const r of [160, 300, 440]) {
      bctx.beginPath();
      bctx.arc(MAIN_TOWER_X, MAIN_TOWER_Y, r, Math.PI, Math.PI * 2);
      bctx.stroke();
    }
    bctx.setLineDash([]);

    // Top assault perimeter warning strip
    bctx.fillStyle = 'rgba(239, 68, 68, 0.12)';
    bctx.fillRect(0, 0, ARENA_WIDTH, 16);
    bctx.strokeStyle = 'rgba(239, 68, 68, 0.35)';
    bctx.beginPath();
    bctx.moveTo(0, 16);
    bctx.lineTo(ARENA_WIDTH, 16);
    bctx.stroke();

    // Fabricator Wall fortification body (y = 620..720)
    const wallGrad = bctx.createLinearGradient(0, WALL_Y, 0, ARENA_HEIGHT);
    wallGrad.addColorStop(0, '#334155');
    wallGrad.addColorStop(0.25, '#1E293B');
    wallGrad.addColorStop(1, '#0F172A');
    bctx.fillStyle = wallGrad;
    bctx.fillRect(0, WALL_Y, ARENA_WIDTH, ARENA_HEIGHT - WALL_Y);

    // Armored wall top battlement lip
    bctx.fillStyle = '#475569';
    bctx.fillRect(0, WALL_Y - 5, ARENA_WIDTH, 9);

    // Hazard chevron / armor seam plates along the wall
    bctx.strokeStyle = '#0F172A';
    bctx.lineWidth = 2;
    for (let x = 20; x < ARENA_WIDTH; x += 40) {
      bctx.beginPath();
      bctx.moveTo(x, WALL_Y + 4);
      bctx.lineTo(x, ARENA_HEIGHT);
      bctx.stroke();
    }

    // Automaton industrial conduit lines behind the wall
    bctx.strokeStyle = 'rgba(239, 68, 68, 0.25)';
    bctx.lineWidth = 2;
    bctx.beginPath();
    bctx.moveTo(20, WALL_Y + 44);
    bctx.lineTo(ARENA_WIDTH - 20, WALL_Y + 44);
    bctx.stroke();

    // Subtle collective floor emblem below main tower
    bctx.fillStyle = 'rgba(148, 163, 184, 0.12)';
    bctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
    bctx.textAlign = 'center';
    bctx.fillText('AUTOMATON COLLECTIVE // FABRICATOR SECTOR 09', ARENA_WIDTH / 2, WALL_Y + 78);

    this.staticBackdrop = surface;
    return surface;
  }

  private drawWallStatusOverlay(ctx: CanvasRenderingContext2D, state: GameState): void {
    const hpRatio = state.wall.maxHp > 0 ? state.wall.hp / state.wall.maxHp : 0;
    const statusColor =
      hpRatio > 0.5 ? '#EF4444' : hpRatio > 0.25 ? '#F59E0B' : '#FF2E4C';

    // Glowing wall energy seam
    ctx.save();
    ctx.strokeStyle = statusColor;
    ctx.globalAlpha = 0.55 + Math.sin(this.animTimeSec * 4) * 0.15;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, WALL_Y - 4);
    ctx.lineTo(ARENA_WIDTH, WALL_Y - 4);
    ctx.stroke();

    // Damage impact flash
    const flash = this.particles.getWallFlashIntensity();
    if (flash > 0.01) {
      ctx.fillStyle = `rgba(239, 68, 68, ${flash * 0.42})`;
      ctx.fillRect(0, WALL_Y - 10, ARENA_WIDTH, 32);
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
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.16)';
      ctx.beginPath();
      ctx.arc(slot.x, slot.y, slot.range, Math.PI, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawAimReticle(ctx: CanvasRenderingContext2D, state: GameState): void {
    const originX = MAIN_TOWER_X;
    const originY = MAIN_TOWER_Y - 12;
    const dirX = Math.cos(state.aim.aimAngleRad);
    const dirY = Math.sin(state.aim.aimAngleRad);

    // Raycast distance to arena boundary
    let maxDist = 800;
    if (dirX > 0.0001) {
      maxDist = Math.min(maxDist, (ARENA_WIDTH - originX) / dirX);
    } else if (dirX < -0.0001) {
      maxDist = Math.min(maxDist, -originX / dirX);
    }
    if (dirY < -0.0001) {
      maxDist = Math.min(maxDist, -originY / dirY);
    }

    // Raycast against nearest intersected enemy
    let hitEnemy = false;
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (!e || e.hp <= 0) continue;
      const toEx = e.x - originX;
      const toEy = e.y - originY;
      const proj = toEx * dirX + toEy * dirY;
      if (proj <= 0 || proj >= maxDist) continue;
      const perpSq = toEx * toEx + toEy * toEy - proj * proj;
      const hitR = e.radius + 4;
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
      ? 'rgba(255, 46, 76, 0.55)'
      : 'rgba(239, 68, 68, 0.25)';
    ctx.lineWidth = activeAim ? 1.6 : 1.1;
    ctx.setLineDash([5, 6]);
    ctx.lineDashOffset = -this.animTimeSec * 45;
    ctx.beginPath();
    ctx.moveTo(originX + dirX * 18, originY + dirY * 18);
    ctx.lineTo(endX, endY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Target reticle pip
    ctx.strokeStyle = hitEnemy ? '#FACC15' : '#FF2E4C';
    ctx.globalAlpha = activeAim ? 0.9 : 0.45;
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

    // Fortified mounting pedestal
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 22, Math.PI, Math.PI * 2);
    ctx.lineTo(22, 16);
    ctx.lineTo(-22, 16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rotating laser blaster mount
    ctx.save();
    ctx.translate(0, -12);
    ctx.rotate(state.aim.aimAngleRad);

    // Blaster barrel assembly
    ctx.fillStyle = '#475569';
    ctx.fillRect(0, -4.5, 22, 9);
    ctx.fillStyle = '#94A3B8';
    ctx.fillRect(4, -2, 18, 4);
    // Glowing red emitter tip
    ctx.fillStyle = '#FF2E4C';
    ctx.fillRect(20, -3, 5, 6);
    ctx.restore();

    // Automaton Grunt armored torso & skull visor
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-13, 6);
    ctx.lineTo(-16, -8);
    ctx.lineTo(-9, -18);
    ctx.lineTo(9, -18);
    ctx.lineTo(16, -8);
    ctx.lineTo(13, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing crimson Automaton eyes
    ctx.fillStyle = '#FF2E4C';
    ctx.fillRect(-6, -12, 4, 3);
    ctx.fillRect(2, -12, 4, 3);

    // Active firing indicator ring
    if (state.aim.isAiming || state.aim.alwaysAutoFire) {
      ctx.strokeStyle = 'rgba(255, 46, 76, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, -6, 21, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawTurretSlot(ctx: CanvasRenderingContext2D, slot: TurretSlotState): void {
    ctx.save();
    ctx.translate(slot.x, slot.y);

    if (!slot.isUnlocked) {
      // Locked slot mounting pad
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fill();
      ctx.setLineDash([]);

      ctx.fillStyle = '#64748B';
      ctx.font = '700 8px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`S0${slot.slotIndex + 1}`, 0, 0);
      ctx.restore();
      return;
    }

    // Unlocked base pad
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Rotating unit head / weapon assembly
    ctx.save();
    ctx.rotate(slot.angleRad);

    switch (slot.unitType) {
      case 'grenadier': {
        // Wide mortar tube with amber plasma core
        ctx.fillStyle = '#475569';
        ctx.fillRect(-6, -8, 16, 16);
        ctx.fillStyle = '#334155';
        ctx.fillRect(6, -6, 12, 12);
        ctx.fillStyle = '#F97316';
        ctx.fillRect(14, -4, 5, 8);
        ctx.fillStyle = '#FF2E4C';
        ctx.fillRect(-2, -3, 4, 6);
        break;
      }
      case 'heavy_devastator': {
        // Twin parallel rapid-fire laser barrels
        ctx.fillStyle = '#475569';
        ctx.fillRect(-7, -9, 14, 18);
        ctx.fillStyle = '#94A3B8';
        ctx.fillRect(5, -7, 15, 4);
        ctx.fillRect(5, 3, 15, 4);
        ctx.fillStyle = '#FF2E4C';
        ctx.fillRect(18, -6.5, 4, 3);
        ctx.fillRect(18, 3.5, 4, 3);
        break;
      }
      case 'rocket_devastator': {
        // Broad rocket pods + targeting core
        ctx.fillStyle = '#334155';
        ctx.fillRect(-8, -11, 16, 22);
        ctx.fillStyle = '#64748B';
        ctx.fillRect(4, -10, 11, 7);
        ctx.fillRect(4, 3, 11, 7);
        // Crimson rocket warhead tips
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(14, -9, 4, 5);
        ctx.fillRect(14, 4, 4, 5);
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(1, -2, 6, 4);
        break;
      }
      case 'hulk_scorcher': {
        // Massive heavy-plated dreadnought chassis + heavy molten plasma cannon
        ctx.fillStyle = '#1E293B';
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#475569';
        ctx.fillRect(4, -7, 17, 14);
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(16, -5, 6, 10);
        ctx.fillStyle = '#FF2E4C';
        ctx.fillRect(-3, -4, 5, 8);
        break;
      }
    }

    ctx.restore();

    // Small level badge below turret
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(-10, 14, 20, 10);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.strokeRect(-10, 14, 20, 10);
    ctx.fillStyle = '#E2E8F0';
    ctx.font = '700 7.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`L${slot.level}`, 0, 19);

    ctx.restore();
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, enemy: EnemyEntity): void {
    ctx.save();
    ctx.translate(enemy.x, enemy.y);

    switch (enemy.type) {
      case 'drop_trooper': {
        // Nimble cobalt human shock trooper
        ctx.fillStyle = '#1D4ED8';
        ctx.strokeStyle = '#93C5FD';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, enemy.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Helmet visor
        ctx.fillStyle = '#E0F2FE';
        ctx.fillRect(-5, 1, 10, 3.5);
        break;
      }

      case 'shield_breacher': {
        // Armored vanguard with front energy riot shield
        ctx.fillStyle = '#334155';
        ctx.strokeStyle = '#60A5FA';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(-12, -12, 24, 22, 5);
        ctx.fill();
        ctx.stroke();

        // Forward glowing cyan riot shield arc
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
        // Heavy bipedal human mech with dual shoulder cannons
        ctx.fillStyle = '#3F4F44';
        ctx.strokeStyle = '#A3E635';
        ctx.lineWidth = 1.6;
        // Shoulder pods
        ctx.fillRect(-20, -10, 8, 18);
        ctx.fillRect(12, -10, 8, 18);
        // Main armored cockpit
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
        // Cockpit viewport
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(-7, -3, 14, 5);
        break;
      }

      case 'orbital_commander': {
        // Boss unit: heavy gold-trimmed command dreadnought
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

        // Command crest core
        ctx.fillStyle = '#38BDF8';
        ctx.fillRect(-12, -4, 24, 7);
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(-5, -14, 10, 6);
        break;
      }
    }

    // Overhead HP bar
    const hpRatio = Math.max(0, Math.min(1, enemy.hp / enemy.maxHp));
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
      // Glowing red laser blaster bolt
      ctx.fillStyle = p.isCritical ? 'rgba(250, 204, 21, 0.35)' : 'rgba(255, 46, 76, 0.35)';
      ctx.fillRect(-12, -4, 18, 8);

      ctx.fillStyle = p.isCritical ? '#FACC15' : '#FF2E4C';
      ctx.fillRect(-10, -2, 15, 4);

      ctx.fillStyle = '#FFF1F2';
      ctx.fillRect(-4, -1, 8, 2);
    } else if (p.sourceUnitType === 'grenadier') {
      // Pulsing AoE plasma grenade orb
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
    } else if (p.sourceUnitType === 'rocket_devastator') {
      // Armor-piercing rocket with exhaust flame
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
    } else if (p.sourceUnitType === 'hulk_scorcher') {
      // Heavy incandescent plasma blast
      ctx.fillStyle = 'rgba(250, 204, 21, 0.35)';
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FEF9C3';
      ctx.beginPath();
      ctx.arc(1, 0, p.radius * 0.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Heavy Devastator rapid repeater bolt
      ctx.fillStyle = '#FF2E4C';
      ctx.fillRect(-8, -1.6, 13, 3.2);
      ctx.fillStyle = '#FECDD3';
      ctx.fillRect(-3, -0.8, 7, 1.6);
    }

    ctx.restore();
  }
}
