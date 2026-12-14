import { ARENA_WIDTH } from '../engine/config';
import type { GameEvent, Vector2D } from '../engine/types';

interface SparkParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface RingEffect {
  active: boolean;
  x: number;
  y: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
}

interface DropBeamEffect {
  active: boolean;
  x: number;
  y: number;
  width: number;
  life: number;
  maxLife: number;
}

interface DropshipEffect {
  active: boolean;
  targetX: number;
  targetY: number;
  fromLeft: boolean;
  elapsed: number;
  duration: number;
  isHeavy: boolean;
}

interface HellpodEffect {
  active: boolean;
  x: number;
  targetY: number;
  elapsed: number;
  duration: number;
}

interface EagleFlybyEffect {
  active: boolean;
  y: number;
  elapsed: number;
  duration: number;
}

interface GunshipFlybyEffect {
  active: boolean;
  y: number;
  elapsed: number;
  duration: number;
  overcharged: boolean;
}

interface BattleScar {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  isCrater: boolean;
}

interface ArcEffect {
  active: boolean;
  points: Vector2D[];
  life: number;
  maxLife: number;
}

interface FloatingText {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
  text: string;
  color: string;
  fontSize: number;
}

const SPARK_POOL_SIZE = 320;
const RING_POOL_SIZE = 64;
const BEAM_POOL_SIZE = 12;
const DROPSHIP_POOL_SIZE = 6;
const HELLPOD_POOL_SIZE = 6;
const EAGLE_POOL_SIZE = 4;
const GUNSHIP_POOL_SIZE = 4;
const SCAR_POOL_SIZE = 48;
const ARC_POOL_SIZE = 24;
const TEXT_POOL_SIZE = 72;

export class ParticlePool {
  private readonly sparks: SparkParticle[];
  private readonly rings: RingEffect[];
  private readonly beams: DropBeamEffect[];
  private readonly dropships: DropshipEffect[];
  private readonly hellpods: HellpodEffect[];
  private readonly eagles: EagleFlybyEffect[];
  private readonly gunships: GunshipFlybyEffect[];
  private readonly scars: BattleScar[];
  private readonly arcs: ArcEffect[];
  private readonly texts: FloatingText[];
  private sparkCursor = 0;
  private ringCursor = 0;
  private beamCursor = 0;
  private dropshipCursor = 0;
  private hellpodCursor = 0;
  private eagleCursor = 0;
  private gunshipCursor = 0;
  private scarCursor = 0;
  private arcCursor = 0;
  private textCursor = 0;
  private wallFlashIntensity = 0;

  constructor() {
    this.sparks = Array.from({ length: SPARK_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 0.3,
      size: 2,
      color: '#FF2E4C',
    }));

    this.rings = Array.from({ length: RING_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      maxRadius: 48,
      life: 0,
      maxLife: 0.3,
      color: '#F97316',
    }));

    this.beams = Array.from({ length: BEAM_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      width: 24,
      life: 0,
      maxLife: 0.45,
    }));

    this.dropships = Array.from({ length: DROPSHIP_POOL_SIZE }, () => ({
      active: false,
      targetX: 200,
      targetY: 320,
      fromLeft: true,
      elapsed: 0,
      duration: 1.35,
      isHeavy: false,
    }));

    this.hellpods = Array.from({ length: HELLPOD_POOL_SIZE }, () => ({
      active: false,
      x: 200,
      targetY: 280,
      elapsed: 0,
      duration: 0.34,
    }));

    this.eagles = Array.from({ length: EAGLE_POOL_SIZE }, () => ({
      active: false,
      y: 300,
      elapsed: 0,
      duration: 0.58,
    }));

    this.gunships = Array.from({ length: GUNSHIP_POOL_SIZE }, () => ({
      active: false,
      y: 300,
      elapsed: 0,
      duration: 0.72,
      overcharged: false,
    }));

    this.scars = Array.from({ length: SCAR_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      radius: 12,
      life: 0,
      maxLife: 9,
      isCrater: false,
    }));

    this.arcs = Array.from({ length: ARC_POOL_SIZE }, () => ({
      active: false,
      points: [],
      life: 0,
      maxLife: 0.22,
    }));

    this.texts = Array.from({ length: TEXT_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      vy: -32,
      life: 0,
      maxLife: 0.65,
      text: '',
      color: '#F8FAFC',
      fontSize: 11,
    }));
  }

  public clear(): void {
    for (let i = 0; i < this.sparks.length; i++) this.sparks[i]!.active = false;
    for (let i = 0; i < this.rings.length; i++) this.rings[i]!.active = false;
    for (let i = 0; i < this.beams.length; i++) this.beams[i]!.active = false;
    for (let i = 0; i < this.dropships.length; i++) this.dropships[i]!.active = false;
    for (let i = 0; i < this.hellpods.length; i++) this.hellpods[i]!.active = false;
    for (let i = 0; i < this.eagles.length; i++) this.eagles[i]!.active = false;
    for (let i = 0; i < this.gunships.length; i++) this.gunships[i]!.active = false;
    for (let i = 0; i < this.scars.length; i++) this.scars[i]!.active = false;
    for (let i = 0; i < this.arcs.length; i++) this.arcs[i]!.active = false;
    for (let i = 0; i < this.texts.length; i++) this.texts[i]!.active = false;
    this.wallFlashIntensity = 0;
  }

  public getWallFlashIntensity(): number {
    return this.wallFlashIntensity;
  }

  public ingestEvents(events: readonly GameEvent[]): void {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!ev) continue;

      switch (ev.type) {
        case 'PROJECTILE_FIRED': {
          const color =
            ev.unitType === 'grenadier' || ev.dropType === 'annihilator_tank'
              ? '#FB923C'
              : ev.unitType === 'hulk_scorcher' || ev.dropType === 'hulk_juggernaut'
                ? '#FACC15'
                : '#FF4D6D';
          for (let j = 0; j < 2; j++) {
            const spread = (Math.random() - 0.5) * 0.7;
            const speed = 45 + Math.random() * 65;
            this.spawnSpark(
              ev.x,
              ev.y,
              Math.cos(ev.angleRad + spread) * speed,
              Math.sin(ev.angleRad + spread) * speed,
              0.1 + Math.random() * 0.08,
              ev.isMainTower ? 2.1 : 1.7,
              color,
            );
          }
          break;
        }

        case 'DROP_LANDED': {
          const isTitan = ev.dropType === 'factory_strider';
          this.spawnBeam(ev.x, ev.y, isTitan ? 44 : 26, isTitan ? 0.6 : 0.42);
          this.spawnDropship(ev.x, ev.y, isTitan);
          this.spawnScar(ev.x, ev.y, isTitan ? 38 : 24, true, 12);
          this.spawnRing(ev.x, ev.y, ev.impactRadius, 0.42, '#FF2E4C');
          for (let j = 0; j < (isTitan ? 32 : 18); j++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 60 + Math.random() * 160;
            this.spawnSpark(
              ev.x,
              ev.y,
              Math.cos(angle) * speed,
              Math.sin(angle) * speed,
              0.28 + Math.random() * 0.25,
              3,
              j % 2 === 0 ? '#FF2E4C' : '#FACC15',
            );
          }
          this.spawnText(
            ev.x,
            ev.y - 26,
            isTitan ? 'FACTORY STRIDER DEPLOYED!' : 'DROPSHIP DELIVERY!',
            '#FF4D6D',
            isTitan ? 13 : 10.5,
            1.1,
          );
          break;
        }

        case 'DEPLOYED_UNIT_DESTROYED': {
          this.spawnScar(ev.x, ev.y, 20, true, 10);
          this.spawnRing(ev.x, ev.y, 34, 0.3, '#EF4444');
          for (let j = 0; j < 14; j++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 40 + Math.random() * 110;
            this.spawnSpark(
              ev.x,
              ev.y,
              Math.cos(angle) * speed,
              Math.sin(angle) * speed,
              0.25 + Math.random() * 0.2,
              2.6,
              j % 2 === 0 ? '#94A3B8' : '#EF4444',
            );
          }
          break;
        }

        case 'ENEMY_HIT': {
          const sparkCount = ev.isCrit ? 6 : 3;
          const sparkColor = ev.isCrit ? '#FACC15' : '#FF2E4C';
          for (let j = 0; j < sparkCount; j++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 35 + Math.random() * 80;
            this.spawnSpark(
              ev.x,
              ev.y,
              Math.cos(angle) * speed,
              Math.sin(angle) * speed,
              0.14 + Math.random() * 0.12,
              ev.isCrit ? 2.4 : 1.7,
              sparkColor,
            );
          }
          this.spawnText(
            ev.x + (Math.random() - 0.5) * 14,
            ev.y - 10,
            ev.isCrit ? `${ev.damage}!` : `${ev.damage}`,
            ev.isCrit ? '#FDE047' : ev.isSplash ? '#FB923C' : '#F8FAFC',
            ev.isCrit ? 12 : 9.5,
            0.48,
          );
          break;
        }

        case 'SPLASH_DETONATED': {
          const color =
            ev.unitType === 'volatile'
              ? '#E879F9'
              : ev.unitType === 'hulk_scorcher' || ev.unitType === 'hulk_juggernaut'
                ? '#FACC15'
                : ev.unitType === 'factory_strider'
                  ? '#FF2E4C'
                  : '#F97316';
          this.spawnScar(ev.x, ev.y, Math.min(34, ev.radius * 0.45), true, 9);
          this.spawnRing(ev.x, ev.y, ev.radius, 0.28, color);
          if (ev.radius >= 65) {
            this.spawnBeam(ev.x, ev.y, ev.radius >= 80 ? 34 : 22, 0.34);
          }
          for (let j = 0; j < 12; j++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 50 + Math.random() * 110;
            this.spawnSpark(
              ev.x,
              ev.y,
              Math.cos(angle) * speed,
              Math.sin(angle) * speed,
              0.2 + Math.random() * 0.18,
              2.6,
              j % 2 === 0 ? color : '#FDE047',
            );
          }
          break;
        }

        case 'ARC_STRUCK': {
          this.spawnArc(ev.points);
          break;
        }

        case 'BEACON_DESTROYED': {
          const isEagle = ev.beaconType === 'eagle_airstrike';
          this.spawnRing(ev.x, ev.y, 44, 0.32, isEagle ? '#FACC15' : '#38BDF8');
          for (let j = 0; j < 18; j++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 55 + Math.random() * 130;
            this.spawnSpark(
              ev.x,
              ev.y,
              Math.cos(angle) * speed,
              Math.sin(angle) * speed,
              0.24 + Math.random() * 0.22,
              2.6,
              j % 2 === 0 ? '#38BDF8' : '#FACC15',
            );
          }
          this.spawnText(
            ev.x,
            ev.y - 18,
            isEagle ? `+${ev.scrap} EAGLE JAMMED!` : `+${ev.scrap} POD JAMMED!`,
            '#FDE047',
            11.5,
            1.05,
          );
          break;
        }

        case 'HELLPOD_LANDED': {
          this.spawnHellpod(ev.x, ev.y);
          this.spawnScar(ev.x, ev.y, 24, true, 11);
          this.spawnRing(ev.x, ev.y, 52, 0.38, '#38BDF8');
          for (let j = 0; j < 16; j++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 50 + Math.random() * 120;
            this.spawnSpark(
              ev.x,
              ev.y,
              Math.cos(angle) * speed,
              Math.sin(angle) * speed,
              0.24 + Math.random() * 0.22,
              2.6,
              j % 2 === 0 ? '#FACC15' : '#38BDF8',
            );
          }
          this.spawnText(ev.x, ev.y - 24, 'HELLPOD IMPACT!', '#38BDF8', 11, 0.95);
          break;
        }

        case 'EAGLE_STRAFED': {
          this.spawnEagleFlyby(ev.y);
          for (const bx of [65, 155, 245, 335]) {
            this.spawnScar(bx, ev.y, 22, true, 10);
            this.spawnRing(bx, ev.y, 44, 0.36, '#F97316');
          }
          this.spawnText(
            ARENA_WIDTH / 2,
            ev.y - 24,
            `EAGLE STRAFE! -${ev.damageToWall} WALL`,
            '#FACC15',
            12,
            1.1,
          );
          break;
        }

        case 'STRATAGEM_CAST': {
          const label =
            ev.stratagemId === 'orbital_barrage'
              ? ev.overcharged
                ? 'OVERCHARGED 380MM BARRAGE!'
                : '380MM ORBITAL BARRAGE!'
              : ev.stratagemId === 'gunship_sweep'
                ? ev.overcharged
                  ? 'OVERCHARGED GUNSHIP WING!'
                  : 'GUNSHIP SWEEP INBOUND!'
                : null;
          if (label) {
            this.spawnText(
              ARENA_WIDTH / 2,
              190,
              label,
              ev.overcharged ? '#FACC15' : '#FF4D6D',
              ev.overcharged ? 13.5 : 12,
              1.15,
            );
          }
          break;
        }

        case 'EMP_WAVE_TRIGGERED': {
          const originX = ARENA_WIDTH / 2;
          const originY = 620;
          this.spawnRing(originX, originY, 680, 0.65, '#38BDF8');
          this.spawnRing(originX, originY, 540, 0.52, '#FF2E4C');
          if (ev.overcharged) {
            this.spawnRing(originX, originY, 620, 0.72, '#FACC15');
          }
          for (let j = 0; j < 26; j++) {
            const angle = -Math.PI + Math.random() * Math.PI;
            const speed = 110 + Math.random() * 210;
            this.spawnSpark(
              originX + (Math.random() - 0.5) * 180,
              originY - 12,
              Math.cos(angle) * speed,
              Math.sin(angle) * speed,
              0.35 + Math.random() * 0.25,
              2.8,
              j % 2 === 0 ? '#38BDF8' : '#FDE047',
            );
          }
          this.spawnText(
            ARENA_WIDTH / 2,
            240,
            ev.overcharged ? 'OVERCHARGED EMP JAMMER!' : 'COLLECTIVE EMP JAMMER!',
            ev.overcharged ? '#FACC15' : '#38BDF8',
            ev.overcharged ? 13.5 : 12,
            1.2,
          );
          break;
        }

        case 'GUNSHIP_SWEPT': {
          this.spawnGunshipFlyby(ev.y, ev.overcharged);
          for (const gx of [75, 160, 240, 325]) {
            this.spawnScar(gx, ev.y, 20, true, 10);
            this.spawnRing(
              gx,
              ev.y,
              ev.overcharged ? 54 : 42,
              0.38,
              ev.overcharged ? '#FACC15' : '#FF2E4C',
            );
          }
          break;
        }

        case 'ENEMY_KILLED': {
          const isBoss = ev.enemyType === 'orbital_commander';
          this.spawnScar(ev.x, ev.y, isBoss ? 28 : 11, isBoss, isBoss ? 14 : 8);
          const count = isBoss ? 36 : 10;
          for (let j = 0; j < count; j++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = (isBoss ? 70 : 40) + Math.random() * (isBoss ? 170 : 90);
            this.spawnSpark(
              ev.x,
              ev.y,
              Math.cos(angle) * speed,
              Math.sin(angle) * speed,
              0.26 + Math.random() * 0.25,
              isBoss ? 3.5 : 2.3,
              j % 3 === 0 ? '#FACC15' : j % 3 === 1 ? '#38BDF8' : '#EF4444',
            );
          }
          if (isBoss) {
            this.spawnRing(ev.x, ev.y, 88, 0.45, '#F59E0B');
          }
          this.spawnText(
            ev.x,
            ev.y - 16,
            `+${ev.scrap}`,
            '#FBBF24',
            isBoss ? 14 : 10,
            0.8,
          );
          break;
        }

        case 'WALL_DAMAGED': {
          this.wallFlashIntensity = Math.min(1, this.wallFlashIntensity + 0.65);
          break;
        }

        case 'WAVE_FAILED': {
          this.wallFlashIntensity = 1;
          break;
        }

        default:
          break;
      }
    }
  }

  public update(dtSec: number): void {
    const safeDt = Math.min(dtSec, 0.05);

    if (this.wallFlashIntensity > 0) {
      this.wallFlashIntensity = Math.max(0, this.wallFlashIntensity - safeDt * 2.8);
    }

    for (let i = 0; i < this.scars.length; i++) {
      const s = this.scars[i]!;
      if (!s.active) continue;
      s.life -= safeDt;
      if (s.life <= 0) s.active = false;
    }

    for (let i = 0; i < this.dropships.length; i++) {
      const d = this.dropships[i]!;
      if (!d.active) continue;
      d.elapsed += safeDt;
      if (d.elapsed >= d.duration) d.active = false;
    }

    for (let i = 0; i < this.hellpods.length; i++) {
      const h = this.hellpods[i]!;
      if (!h.active) continue;
      h.elapsed += safeDt;
      if (h.elapsed >= h.duration) h.active = false;
    }

    for (let i = 0; i < this.eagles.length; i++) {
      const e = this.eagles[i]!;
      if (!e.active) continue;
      e.elapsed += safeDt;
      if (e.elapsed >= e.duration) e.active = false;
    }

    for (let i = 0; i < this.gunships.length; i++) {
      const g = this.gunships[i]!;
      if (!g.active) continue;
      g.elapsed += safeDt;
      if (g.elapsed >= g.duration) g.active = false;
    }

    for (let i = 0; i < this.sparks.length; i++) {
      const p = this.sparks[i]!;
      if (!p.active) continue;
      p.life -= safeDt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      p.vx *= 0.94;
      p.vy *= 0.94;
    }

    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i]!;
      if (!r.active) continue;
      r.life -= safeDt;
      if (r.life <= 0) r.active = false;
    }

    for (let i = 0; i < this.beams.length; i++) {
      const b = this.beams[i]!;
      if (!b.active) continue;
      b.life -= safeDt;
      if (b.life <= 0) b.active = false;
    }

    for (let i = 0; i < this.arcs.length; i++) {
      const a = this.arcs[i]!;
      if (!a.active) continue;
      a.life -= safeDt;
      if (a.life <= 0) a.active = false;
    }

    for (let i = 0; i < this.texts.length; i++) {
      const t = this.texts[i]!;
      if (!t.active) continue;
      t.life -= safeDt;
      if (t.life <= 0) {
        t.active = false;
        continue;
      }
      t.y += t.vy * safeDt;
    }
  }

  public renderGroundEffects(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.scars.length; i++) {
      const s = this.scars[i]!;
      if (!s.active) continue;
      const alpha = Math.min(1, s.life / Math.min(3, s.maxLife));
      ctx.save();
      ctx.globalAlpha = alpha * (s.isCrater ? 0.55 : 0.4);
      ctx.fillStyle = '#05070B';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.fill();

      if (s.isCrater) {
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.35)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.radius * 0.72, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // 0. Descending Orbital Drop Beams
    for (let i = 0; i < this.beams.length; i++) {
      const b = this.beams[i]!;
      if (!b.active) continue;
      const alpha = Math.max(0, b.life / b.maxLife);
      const w = b.width * (0.4 + alpha * 0.6);

      ctx.save();
      ctx.globalAlpha = alpha * 0.45;
      ctx.fillStyle = '#FF2E4C';
      ctx.fillRect(b.x - w / 2, 0, w, b.y);
      ctx.globalAlpha = alpha * 0.85;
      ctx.fillStyle = '#FFE4E6';
      ctx.fillRect(b.x - w * 0.16, 0, w * 0.32, b.y);
      ctx.restore();
    }

    // 1. Shockwave rings
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i]!;
      if (!r.active) continue;
      const progress = 1 - r.life / r.maxLife;
      const radius = Math.max(4, r.maxRadius * progress);
      const alpha = Math.max(0, 1 - progress);

      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3 * (1 - progress * 0.6);
      ctx.beginPath();
      ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = alpha * 0.18;
      ctx.fillStyle = r.color;
      ctx.fill();
      ctx.restore();
    }

    // 1.5 Chain Arc Lightning polylines
    for (let i = 0; i < this.arcs.length; i++) {
      const a = this.arcs[i]!;
      if (!a.active || a.points.length < 2) continue;
      const alpha = Math.max(0, a.life / a.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      const first = a.points[0]!;
      ctx.moveTo(first.x, first.y);
      for (let k = 1; k < a.points.length; k++) {
        const prev = a.points[k - 1]!;
        const curr = a.points[k]!;
        const midX = (prev.x + curr.x) * 0.5 + (Math.random() - 0.5) * 14;
        const midY = (prev.y + curr.y) * 0.5 + (Math.random() - 0.5) * 14;
        ctx.lineTo(midX, midY);
        ctx.lineTo(curr.x, curr.y);
      }
      ctx.stroke();

      ctx.strokeStyle = '#F8FAFC';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }

    // 2. Spark particles
    for (let i = 0; i < this.sparks.length; i++) {
      const p = this.sparks[i]!;
      if (!p.active) continue;
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    // 2.5 Swooping Automaton Dropships, Plunging Hellpods & Screaming Eagle Jets
    for (let i = 0; i < this.dropships.length; i++) {
      const d = this.dropships[i]!;
      if (!d.active) continue;
      this.drawDropship(ctx, d);
    }
    for (let i = 0; i < this.hellpods.length; i++) {
      const h = this.hellpods[i]!;
      if (!h.active) continue;
      this.drawHellpod(ctx, h);
    }
    for (let i = 0; i < this.eagles.length; i++) {
      const e = this.eagles[i]!;
      if (!e.active) continue;
      this.drawEagleFlyby(ctx, e);
    }
    for (let i = 0; i < this.gunships.length; i++) {
      const g = this.gunships[i]!;
      if (!g.active) continue;
      this.drawGunshipFlyby(ctx, g);
    }

    // 3. Floating damage & scrap numbers
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < this.texts.length; i++) {
      const t = this.texts[i]!;
      if (!t.active) continue;
      const alpha = Math.min(1, (t.life / t.maxLife) * 1.4);
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${t.fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillStyle = '#020617';
      ctx.fillText(t.text, t.x + 1, t.y + 1);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }

  private drawDropship(ctx: CanvasRenderingContext2D, d: DropshipEffect): void {
    const t = Math.max(0, Math.min(1, d.elapsed / d.duration));
    // Smooth swoop-in (0..0.3), brief hover (0.3..0.55), fast exit bank (0.55..1.0)
    const startX = d.fromLeft ? -70 : ARENA_WIDTH + 70;
    const endX = d.fromLeft ? ARENA_WIDTH + 80 : -80;
    let x = d.targetX;
    let y = d.targetY - 26;
    let tilt = 0;

    if (t < 0.3) {
      const k = 1 - Math.pow(1 - t / 0.3, 2);
      x = startX + (d.targetX - startX) * k;
      y = d.targetY - 64 + 38 * k;
      tilt = (d.fromLeft ? 0.14 : -0.14) * (1 - k);
    } else if (t > 0.55) {
      const k = Math.pow((t - 0.55) / 0.45, 2);
      x = d.targetX + (endX - d.targetX) * k;
      y = d.targetY - 26 - 52 * k;
      tilt = (d.fromLeft ? -0.18 : 0.18) * k;
    }

    const scale = d.isHeavy ? 1.25 : 0.95;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.scale(scale, scale);

    // Shadow cast onto terrain below
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(0, 26, 30, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Twin VTOL crimson thruster plumes
    ctx.fillStyle = 'rgba(255, 46, 76, 0.75)';
    ctx.fillRect(-26, 6, 9, 12);
    ctx.fillRect(17, 6, 9, 12);
    ctx.fillStyle = '#FFE4E6';
    ctx.fillRect(-24, 7, 5, 6);
    ctx.fillRect(19, 7, 5, 6);

    // Angular Automaton Dropship hull
    ctx.fillStyle = '#181B22';
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-34, -4);
    ctx.lineTo(-18, -14);
    ctx.lineTo(18, -14);
    ctx.lineTo(34, -4);
    ctx.lineTo(28, 8);
    ctx.lineTo(-28, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Crimson cockpit optics & engine pods
    ctx.fillStyle = '#FF2E4C';
    ctx.fillRect(-8, -9, 16, 4);
    ctx.fillStyle = '#334155';
    ctx.fillRect(-30, -2, 12, 9);
    ctx.fillRect(18, -2, 12, 9);

    ctx.restore();
  }

  private drawHellpod(ctx: CanvasRenderingContext2D, h: HellpodEffect): void {
    const t = Math.max(0, Math.min(1, h.elapsed / h.duration));
    const y = h.targetY * Math.min(1, t / 0.55);
    const alpha = t > 0.55 ? 1 - (t - 0.55) / 0.45 : 1;

    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    // Fiery re-entry streak
    ctx.fillStyle = 'rgba(250, 204, 21, 0.45)';
    ctx.fillRect(h.x - 5, Math.max(0, y - 90), 10, Math.min(90, y));
    ctx.fillStyle = '#E0F2FE';
    ctx.fillRect(h.x - 2, Math.max(0, y - 55), 4, Math.min(55, y));

    // Metallic Hellpod capsule
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(h.x, y + 10);
    ctx.lineTo(h.x + 8, y - 4);
    ctx.lineTo(h.x + 6, y - 16);
    ctx.lineTo(h.x - 6, y - 16);
    ctx.lineTo(h.x - 8, y - 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawEagleFlyby(ctx: CanvasRenderingContext2D, e: EagleFlybyEffect): void {
    const t = Math.max(0, Math.min(1, e.elapsed / e.duration));
    const x = -70 + (ARENA_WIDTH + 140) * t;

    ctx.save();
    // Glowing twin afterburner contrails across the lane
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(Math.max(0, x - 160), e.y - 6);
    ctx.lineTo(x - 16, e.y - 6);
    ctx.moveTo(Math.max(0, x - 160), e.y + 6);
    ctx.lineTo(x - 16, e.y + 6);
    ctx.stroke();

    // Swept-wing Super-Earth Eagle Fighter Jet
    ctx.translate(x, e.y);
    ctx.fillStyle = '#1E3A8A';
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(26, 0);
    ctx.lineTo(2, -8);
    ctx.lineTo(-14, -26);
    ctx.lineTo(-22, -22);
    ctx.lineTo(-14, -6);
    ctx.lineTo(-24, -4);
    ctx.lineTo(-24, 4);
    ctx.lineTo(-14, 6);
    ctx.lineTo(-22, 22);
    ctx.lineTo(-14, 26);
    ctx.lineTo(2, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Cockpit canopy
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(4, -2.5, 10, 5);
    ctx.restore();
  }

  private drawGunshipFlyby(ctx: CanvasRenderingContext2D, g: GunshipFlybyEffect): void {
    const t = Math.max(0, Math.min(1, g.elapsed / g.duration));
    const x = ARENA_WIDTH + 75 - (ARENA_WIDTH + 150) * t;

    ctx.save();
    // Sweeping crimson laser swath across the target corridor
    ctx.strokeStyle = g.overcharged
      ? 'rgba(250, 204, 21, 0.5)'
      : 'rgba(255, 46, 76, 0.55)';
    ctx.lineWidth = g.overcharged ? 7 : 4.5;
    ctx.beginPath();
    ctx.moveTo(x - 10, g.y - 38);
    ctx.lineTo(x - 10, g.y + 52);
    ctx.stroke();

    // Crimson thruster contrails trailing to the right
    ctx.strokeStyle = 'rgba(255, 46, 76, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + 22, g.y - 12);
    ctx.lineTo(Math.min(ARENA_WIDTH + 40, x + 155), g.y - 12);
    ctx.moveTo(x + 22, g.y + 12);
    ctx.lineTo(Math.min(ARENA_WIDTH + 40, x + 155), g.y + 12);
    ctx.stroke();

    // Angular charcoal-and-crimson Automaton Gunship silhouette
    ctx.translate(x, g.y);
    ctx.fillStyle = '#14171F';
    ctx.strokeStyle = g.overcharged ? '#FACC15' : '#FF2E4C';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-28, 0);
    ctx.lineTo(-10, -14);
    ctx.lineTo(14, -24);
    ctx.lineTo(24, -18);
    ctx.lineTo(18, -6);
    ctx.lineTo(26, -4);
    ctx.lineTo(26, 4);
    ctx.lineTo(18, 6);
    ctx.lineTo(24, 18);
    ctx.lineTo(14, 24);
    ctx.lineTo(-10, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing crimson nose sensor bar
    ctx.fillStyle = '#FF2E4C';
    ctx.fillRect(-18, -3, 12, 6);
    ctx.fillStyle = '#FFE4E6';
    ctx.fillRect(-16, -1.5, 6, 3);
    ctx.restore();
  }

  private spawnSpark(
    x: number,
    y: number,
    vx: number,
    vy: number,
    maxLife: number,
    size: number,
    color: string,
  ): void {
    const p = this.sparks[this.sparkCursor]!;
    this.sparkCursor = (this.sparkCursor + 1) % SPARK_POOL_SIZE;
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.size = size;
    p.color = color;
  }

  private spawnRing(
    x: number,
    y: number,
    maxRadius: number,
    maxLife: number,
    color: string,
  ): void {
    const r = this.rings[this.ringCursor]!;
    this.ringCursor = (this.ringCursor + 1) % RING_POOL_SIZE;
    r.active = true;
    r.x = x;
    r.y = y;
    r.maxRadius = maxRadius;
    r.life = maxLife;
    r.maxLife = maxLife;
    r.color = color;
  }

  private spawnBeam(x: number, y: number, width: number, maxLife: number): void {
    const b = this.beams[this.beamCursor]!;
    this.beamCursor = (this.beamCursor + 1) % BEAM_POOL_SIZE;
    b.active = true;
    b.x = x;
    b.y = y;
    b.width = width;
    b.life = maxLife;
    b.maxLife = maxLife;
  }

  private spawnDropship(x: number, y: number, isHeavy: boolean): void {
    const d = this.dropships[this.dropshipCursor]!;
    this.dropshipCursor = (this.dropshipCursor + 1) % DROPSHIP_POOL_SIZE;
    d.active = true;
    d.targetX = x;
    d.targetY = y;
    d.fromLeft = x >= ARENA_WIDTH / 2;
    d.elapsed = 0;
    d.duration = isHeavy ? 1.55 : 1.25;
    d.isHeavy = isHeavy;
  }

  private spawnHellpod(x: number, targetY: number): void {
    const h = this.hellpods[this.hellpodCursor]!;
    this.hellpodCursor = (this.hellpodCursor + 1) % HELLPOD_POOL_SIZE;
    h.active = true;
    h.x = x;
    h.targetY = targetY;
    h.elapsed = 0;
    h.duration = 0.34;
  }

  private spawnEagleFlyby(y: number): void {
    const e = this.eagles[this.eagleCursor]!;
    this.eagleCursor = (this.eagleCursor + 1) % EAGLE_POOL_SIZE;
    e.active = true;
    e.y = y;
    e.elapsed = 0;
    e.duration = 0.58;
  }

  private spawnGunshipFlyby(y: number, overcharged: boolean): void {
    const g = this.gunships[this.gunshipCursor]!;
    this.gunshipCursor = (this.gunshipCursor + 1) % GUNSHIP_POOL_SIZE;
    g.active = true;
    g.y = y;
    g.elapsed = 0;
    g.duration = 0.72;
    g.overcharged = overcharged;
  }

  private spawnScar(
    x: number,
    y: number,
    radius: number,
    isCrater: boolean,
    maxLife: number,
  ): void {
    const s = this.scars[this.scarCursor]!;
    this.scarCursor = (this.scarCursor + 1) % SCAR_POOL_SIZE;
    s.active = true;
    s.x = x;
    s.y = y;
    s.radius = radius;
    s.life = maxLife;
    s.maxLife = maxLife;
    s.isCrater = isCrater;
  }

  private spawnArc(points: Vector2D[]): void {
    const a = this.arcs[this.arcCursor]!;
    this.arcCursor = (this.arcCursor + 1) % ARC_POOL_SIZE;
    a.active = true;
    a.points = points;
    a.life = 0.22;
    a.maxLife = 0.22;
  }

  private spawnText(
    x: number,
    y: number,
    text: string,
    color: string,
    fontSize: number,
    maxLife: number,
  ): void {
    const t = this.texts[this.textCursor]!;
    this.textCursor = (this.textCursor + 1) % TEXT_POOL_SIZE;
    t.active = true;
    t.x = x;
    t.y = y;
    t.vy = -34;
    t.life = maxLife;
    t.maxLife = maxLife;
    t.text = text;
    t.color = color;
    t.fontSize = fontSize;
  }
}
