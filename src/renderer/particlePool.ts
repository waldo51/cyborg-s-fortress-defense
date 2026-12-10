import type { GameEvent } from '../engine/types';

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

const SPARK_POOL_SIZE = 256;
const RING_POOL_SIZE = 48;
const TEXT_POOL_SIZE = 64;

export class ParticlePool {
  private readonly sparks: SparkParticle[];
  private readonly rings: RingEffect[];
  private readonly texts: FloatingText[];
  private sparkCursor = 0;
  private ringCursor = 0;
  private textCursor = 0;
  private wallFlashIntensity = 0;
  private screenShakeIntensity = 0;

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
    for (let i = 0; i < this.sparks.length; i++) {
      this.sparks[i]!.active = false;
    }
    for (let i = 0; i < this.rings.length; i++) {
      this.rings[i]!.active = false;
    }
    for (let i = 0; i < this.texts.length; i++) {
      this.texts[i]!.active = false;
    }
    this.wallFlashIntensity = 0;
    this.screenShakeIntensity = 0;
  }

  public getWallFlashIntensity(): number {
    return this.wallFlashIntensity;
  }

  public getScreenShakeIntensity(): number {
    return this.screenShakeIntensity;
  }

  public ingestEvents(events: readonly GameEvent[]): void {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!ev) continue;

      switch (ev.type) {
        case 'PROJECTILE_FIRED': {
          const color =
            ev.unitType === 'grenadier'
              ? '#FB923C'
              : ev.unitType === 'hulk_scorcher'
                ? '#FACC15'
                : '#FF4D6D';
          for (let j = 0; j < 3; j++) {
            const spread = (Math.random() - 0.5) * 0.7;
            const speed = 45 + Math.random() * 65;
            this.spawnSpark(
              ev.x,
              ev.y,
              Math.cos(ev.angleRad + spread) * speed,
              Math.sin(ev.angleRad + spread) * speed,
              0.12 + Math.random() * 0.08,
              ev.isMainTower ? 2.2 : 1.8,
              color,
            );
          }
          break;
        }

        case 'ENEMY_HIT': {
          const sparkCount = ev.isCrit ? 8 : 4;
          const sparkColor = ev.isCrit ? '#FACC15' : '#FF2E4C';
          for (let j = 0; j < sparkCount; j++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 35 + Math.random() * 85;
            this.spawnSpark(
              ev.x,
              ev.y,
              Math.cos(angle) * speed,
              Math.sin(angle) * speed,
              0.16 + Math.random() * 0.14,
              ev.isCrit ? 2.6 : 1.8,
              sparkColor,
            );
          }
          this.spawnText(
            ev.x + (Math.random() - 0.5) * 14,
            ev.y - 10,
            ev.isCrit ? `${ev.damage}!` : `${ev.damage}`,
            ev.isCrit ? '#FDE047' : ev.isSplash ? '#FB923C' : '#F8FAFC',
            ev.isCrit ? 13 : 10,
            0.52,
          );
          break;
        }

        case 'SPLASH_DETONATED': {
          const color = ev.unitType === 'hulk_scorcher' ? '#FACC15' : '#F97316';
          this.spawnRing(ev.x, ev.y, ev.radius, 0.28, color);
          for (let j = 0; j < 14; j++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 50 + Math.random() * 120;
            this.spawnSpark(
              ev.x,
              ev.y,
              Math.cos(angle) * speed,
              Math.sin(angle) * speed,
              0.22 + Math.random() * 0.2,
              2.8,
              j % 2 === 0 ? '#FB923C' : '#FDE047',
            );
          }
          break;
        }

        case 'ENEMY_KILLED': {
          const isBoss = ev.enemyType === 'orbital_commander';
          const count = isBoss ? 36 : 12;
          for (let j = 0; j < count; j++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = (isBoss ? 70 : 40) + Math.random() * (isBoss ? 170 : 95);
            this.spawnSpark(
              ev.x,
              ev.y,
              Math.cos(angle) * speed,
              Math.sin(angle) * speed,
              0.28 + Math.random() * 0.28,
              isBoss ? 3.5 : 2.4,
              j % 3 === 0 ? '#38BDF8' : j % 3 === 1 ? '#F59E0B' : '#EF4444',
            );
          }
          if (isBoss) {
            this.spawnRing(ev.x, ev.y, 85, 0.45, '#F59E0B');
            this.screenShakeIntensity = Math.max(this.screenShakeIntensity, 7);
          }
          this.spawnText(
            ev.x,
            ev.y - 16,
            `+${ev.scrap} SCRAP`,
            '#FBBF24',
            isBoss ? 14 : 10,
            0.85,
          );
          break;
        }

        case 'WALL_DAMAGED': {
          this.wallFlashIntensity = Math.min(1, this.wallFlashIntensity + 0.65);
          this.screenShakeIntensity = Math.min(6, this.screenShakeIntensity + 2.8);
          break;
        }

        case 'WAVE_FAILED': {
          this.wallFlashIntensity = 1;
          this.screenShakeIntensity = 8;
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
    if (this.screenShakeIntensity > 0) {
      this.screenShakeIntensity = Math.max(0, this.screenShakeIntensity - safeDt * 18);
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
      if (r.life <= 0) {
        r.active = false;
      }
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

  public render(ctx: CanvasRenderingContext2D): void {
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

      ctx.globalAlpha = alpha * 0.2;
      ctx.fillStyle = r.color;
      ctx.fill();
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
