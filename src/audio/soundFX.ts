import type { GameEvent } from '../engine/types';

class SoundFXController {
  private ctx: AudioContext | null = null;
  private muted = false;
  private lastShotSoundAt = 0;
  private lastHitSoundAt = 0;

  public unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public handleEvents(events: readonly GameEvent[]): void {
    if (events.length === 0) return;

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!ev) continue;

      switch (ev.type) {
        case 'PROJECTILE_FIRED':
          this.playShot(ev.isMainTower, ev.unitType ?? ev.dropType);
          break;
        case 'SPLASH_DETONATED':
          this.playExplosion(ev.unitType === 'factory_strider' ? 1.3 : 1);
          break;
        case 'ARC_STRUCK':
          this.playArcZap();
          break;
        case 'BEACON_SPAWNED':
          this.playBeaconAlert(ev.beaconType === 'eagle_airstrike');
          break;
        case 'BEACON_DESTROYED':
          this.playBeaconJammed();
          break;
        case 'HELLPOD_LANDED':
          this.playHellpodImpact();
          break;
        case 'EAGLE_STRAFED':
          this.playEagleStrafe();
          this.vibrate([20, 25, 20]);
          break;
        case 'STRATAGEM_CAST':
          if (ev.overcharged) {
            this.playWarHorn();
          } else {
            this.playVoxChirp();
          }
          break;
        case 'EMP_WAVE_TRIGGERED':
          this.playEmpPulse(ev.overcharged);
          this.vibrate([25, 20, 35]);
          break;
        case 'GUNSHIP_SWEPT':
          this.playGunshipSweep(ev.overcharged);
          this.vibrate([20, 15, 25]);
          break;
        case 'DROP_LANDED':
          this.playOrbitalDropImpact();
          if (ev.dropType === 'factory_strider') {
            this.playWarHorn();
          }
          this.vibrate([25, 20, 40]);
          break;
        case 'ENEMY_HIT':
          if (ev.isCrit) {
            this.playCritPing();
          }
          break;
        case 'ENEMY_KILLED':
          if (ev.enemyType === 'orbital_commander') {
            this.playBossEliminated();
            this.vibrate(25);
          } else {
            this.playKillPop();
          }
          break;
        case 'WALL_DAMAGED':
          this.playWallAlarm();
          this.vibrate(15);
          break;
        case 'WAVE_CLEARED':
          this.playWaveClear();
          break;
        case 'WAVE_FAILED':
          this.playDefeat();
          this.vibrate([30, 40, 30]);
          break;
        case 'UPGRADE_PURCHASED':
          this.playUpgradeClick();
          break;
        default:
          break;
      }
    }
  }

  private vibrate(pattern: number | number[]): void {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore blocked haptics
      }
    }
  }

  private getActiveContext(): AudioContext | null {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  private playTone(
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    durationSec: number,
    peakGain: number,
    delaySec = 0,
  ): void {
    const ctx = this.getActiveContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + durationSec);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.01);
  }

  public playWarHorn(): void {
    // Deep brassy 4-note Automaton war-march motif
    this.playTone('sawtooth', 110, 108, 0.24, 0.085, 0);
    this.playTone('triangle', 55, 54, 0.26, 0.09, 0);
    this.playTone('sawtooth', 110, 108, 0.2, 0.08, 0.26);
    this.playTone('sawtooth', 130.8, 128, 0.2, 0.085, 0.48);
    this.playTone('sawtooth', 98, 92, 0.55, 0.1, 0.72);
    this.playTone('triangle', 49, 46, 0.58, 0.1, 0.72);
  }

  public playVoxChirp(): void {
    // Robotic Automaton binary transmission burst
    this.playTone('square', 680, 920, 0.04, 0.03, 0);
    this.playTone('square', 520, 440, 0.045, 0.03, 0.05);
    this.playTone('square', 840, 620, 0.05, 0.028, 0.105);
  }

  public playCodeStep(stepIndex: number): void {
    const baseFreq = 540 + stepIndex * 115;
    this.playTone('square', baseFreq, baseFreq * 1.12, 0.055, 0.045);
  }

  public playCodeSuccess(): void {
    this.playTone('square', 720, 1080, 0.07, 0.055, 0);
    this.playTone('triangle', 1080, 1560, 0.14, 0.06, 0.06);
  }

  public playCodeError(): void {
    this.playTone('sawtooth', 260, 140, 0.14, 0.065, 0);
    this.playTone('sawtooth', 190, 110, 0.16, 0.06, 0.09);
  }

  private playEmpPulse(overcharged: boolean): void {
    this.playTone('sine', 240, 36, overcharged ? 0.55 : 0.4, 0.13, 0);
    this.playTone('sawtooth', 1650, 280, 0.32, 0.065, 0.03);
    this.playTone('triangle', 920, 1800, 0.22, 0.05, 0.09);
  }

  private playGunshipSweep(overcharged: boolean): void {
    this.playTone('sawtooth', 180, 420, 0.34, 0.08, 0);
    this.playTone('square', 640, 220, 0.08, 0.055, 0.05);
    this.playTone('square', 680, 240, 0.08, 0.055, 0.14);
    this.playTone('square', 720, 260, 0.09, overcharged ? 0.07 : 0.055, 0.23);
  }

  private playShot(isMainTower: boolean, unitType?: string): void {
    const ctx = this.getActiveContext();
    if (!ctx) return;
    const nowMs = ctx.currentTime * 1000;
    if (nowMs - this.lastShotSoundAt < 45) return;
    this.lastShotSoundAt = nowMs;

    if (isMainTower) {
      this.playTone('sawtooth', 720, 185, 0.062, 0.042);
    } else if (unitType === 'grenadier' || unitType === 'annihilator_tank') {
      this.playTone('triangle', 190, 68, 0.11, 0.07);
    } else if (unitType === 'rocket_devastator' || unitType === 'factory_strider') {
      this.playTone('sawtooth', 240, 88, 0.12, 0.065);
    } else if (
      unitType === 'hulk_scorcher' ||
      unitType === 'hulk_juggernaut' ||
      unitType === 'shredder_autocannon'
    ) {
      this.playTone('square', 175, 72, 0.095, 0.06);
    } else {
      this.playTone('square', 860, 310, 0.042, 0.028);
    }
  }

  private playOrbitalDropImpact(): void {
    this.playTone('sawtooth', 420, 48, 0.28, 0.12);
    this.playTone('triangle', 120, 28, 0.36, 0.13, 0.03);
    this.playTone('square', 180, 90, 0.14, 0.06, 0.08);
  }

  private playExplosion(intensity: number): void {
    this.playTone('sawtooth', 160, 38, 0.18 * intensity, 0.085 * intensity);
    this.playTone('triangle', 95, 32, 0.22 * intensity, 0.075 * intensity);
  }

  private playArcZap(): void {
    this.playTone('sawtooth', 1400, 620, 0.07, 0.045);
    this.playTone('sine', 960, 1850, 0.05, 0.03, 0.02);
  }

  private playBeaconAlert(isEagle: boolean): void {
    if (isEagle) {
      this.playTone('square', 980, 1120, 0.08, 0.05, 0);
      this.playTone('square', 1120, 1320, 0.09, 0.05, 0.1);
    } else {
      this.playTone('triangle', 740, 880, 0.08, 0.045, 0);
      this.playTone('triangle', 880, 740, 0.08, 0.045, 0.1);
    }
  }

  private playBeaconJammed(): void {
    this.playTone('sine', 620, 980, 0.07, 0.055, 0);
    this.playTone('sine', 980, 1420, 0.11, 0.055, 0.06);
  }

  private playHellpodImpact(): void {
    this.playTone('sine', 950, 160, 0.14, 0.05, 0);
    this.playTone('sawtooth', 140, 42, 0.22, 0.09, 0.12);
  }

  private playEagleStrafe(): void {
    this.playTone('sawtooth', 620, 140, 0.35, 0.08, 0);
    this.playTone('triangle', 150, 42, 0.14, 0.09, 0.08);
    this.playTone('triangle', 150, 42, 0.14, 0.09, 0.18);
    this.playTone('triangle', 150, 42, 0.16, 0.09, 0.28);
  }

  private playCritPing(): void {
    const ctx = this.getActiveContext();
    if (!ctx) return;
    const nowMs = ctx.currentTime * 1000;
    if (nowMs - this.lastHitSoundAt < 55) return;
    this.lastHitSoundAt = nowMs;
    this.playTone('sine', 1240, 1680, 0.055, 0.032);
  }

  private playKillPop(): void {
    const ctx = this.getActiveContext();
    if (!ctx) return;
    const nowMs = ctx.currentTime * 1000;
    if (nowMs - this.lastHitSoundAt < 40) return;
    this.lastHitSoundAt = nowMs;
    this.playTone('triangle', 420, 140, 0.058, 0.038);
  }

  private playBossEliminated(): void {
    this.playTone('sawtooth', 190, 45, 0.35, 0.12);
    this.playTone('square', 440, 880, 0.18, 0.07, 0.12);
    this.playTone('square', 660, 1100, 0.22, 0.07, 0.24);
  }

  private playWallAlarm(): void {
    this.playTone('square', 180, 130, 0.09, 0.06);
  }

  private playWaveClear(): void {
    this.playTone('triangle', 440, 554, 0.12, 0.06, 0);
    this.playTone('triangle', 554, 659, 0.14, 0.06, 0.1);
    this.playTone('triangle', 659, 880, 0.22, 0.07, 0.2);
  }

  private playDefeat(): void {
    this.playTone('sawtooth', 260, 180, 0.18, 0.07, 0);
    this.playTone('sawtooth', 180, 95, 0.26, 0.08, 0.15);
    this.playTone('sawtooth', 110, 45, 0.35, 0.08, 0.32);
  }

  private playUpgradeClick(): void {
    this.playTone('sine', 520, 780, 0.06, 0.05);
    this.playTone('sine', 780, 1040, 0.07, 0.045, 0.045);
  }
}

export const soundFX = new SoundFXController();
