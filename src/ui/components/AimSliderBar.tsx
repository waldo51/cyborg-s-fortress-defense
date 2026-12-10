import { useCallback, useRef } from 'react';
import { Crosshair } from 'lucide-react';
import { soundFX } from '../../audio/soundFX';
import { AIM_MAX_RAD, AIM_MIN_RAD } from '../../engine/config';
import type { GameAction } from '../../engine/types';

interface AimSliderBarProps {
  aimAngleRad: number;
  isAiming: boolean;
  alwaysAutoFire: boolean;
  isPlaying: boolean;
  dispatch: (action: GameAction) => void;
}

const ANGLE_SPAN = AIM_MAX_RAD - AIM_MIN_RAD;
const TRACK_INSET_PX = 18;

export function AimSliderBar({
  aimAngleRad,
  isAiming,
  alwaysAutoFire,
  isPlaying,
  dispatch,
}: AimSliderBarProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const activePointerIdRef = useRef<number | null>(null);

  const ratioFromAngle = Math.max(
    0,
    Math.min(1, (aimAngleRad - AIM_MIN_RAD) / ANGLE_SPAN),
  );

  const angleFromClientX = useCallback((clientX: number): number => {
    const track = trackRef.current;
    if (!track) return -Math.PI / 2;
    const rect = track.getBoundingClientRect();
    const usableWidth = Math.max(1, rect.width - TRACK_INSET_PX * 2);
    const ratio = Math.max(
      0,
      Math.min(1, (clientX - rect.left - TRACK_INSET_PX) / usableWidth),
    );
    return AIM_MIN_RAD + ratio * ANGLE_SPAN;
  }, []);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      soundFX.unlock();
      e.preventDefault();
      activePointerIdRef.current = e.pointerId;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore on synthetic events
      }
      const angleRad = angleFromClientX(e.clientX);
      dispatch({ type: 'AIM_START', payload: { angleRad } });
    },
    [angleFromClientX, dispatch],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (activePointerIdRef.current !== e.pointerId) return;
      e.preventDefault();
      const angleRad = angleFromClientX(e.clientX);
      dispatch({ type: 'AIM_MOVE', payload: { angleRad } });
    },
    [angleFromClientX, dispatch],
  );

  const onPointerUpOrCancel = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (activePointerIdRef.current !== e.pointerId) return;
      activePointerIdRef.current = null;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
      dispatch({ type: 'AIM_END' });
    },
    [dispatch],
  );

  const isActiveFire = isPlaying && (isAiming || alwaysAutoFire);

  return (
    <div className="relative z-20 shrink-0 border-t border-slate-800/90 bg-slate-950/95 px-3 py-1.5">
      <div
        ref={trackRef}
        role="slider"
        aria-label="Blaster Aim Slider"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(ratioFromAngle * 100)}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUpOrCancel}
        onPointerCancel={onPointerUpOrCancel}
        className={`relative flex h-11 w-full touch-none items-center rounded-lg border transition-colors ${
          isAiming
            ? 'border-red-500/80 bg-slate-900 shadow-inner shadow-red-950/60'
            : 'border-slate-700/80 bg-slate-900/90'
        }`}
      >
        {/* Subtle directional tick marks across the firing arc */}
        <div className="pointer-events-none absolute inset-x-[18px] top-1/2 flex -translate-y-1/2 items-center justify-between">
          {Array.from({ length: 9 }).map((_, idx) => (
            <span
              key={idx}
              className={`block w-px ${
                idx === 4
                  ? 'h-4 bg-red-500/50'
                  : idx % 2 === 0
                    ? 'h-2.5 bg-slate-600/70'
                    : 'h-1.5 bg-slate-700/70'
              }`}
            />
          ))}
        </div>

        {/* Center recessed rail with pixel-aligned crimson beam highlight */}
        <div className="pointer-events-none absolute inset-x-[18px] top-1/2 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-slate-950 ring-1 ring-slate-800">
          <div
            className="absolute inset-y-0 rounded-full bg-red-500/65"
            style={{
              left: `${Math.min(50, ratioFromAngle * 100)}%`,
              width: `${Math.abs(ratioFromAngle - 0.5) * 100}%`,
            }}
          />
        </div>

        {/* Subtle helper label when idle */}
        {!isAiming && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-between px-3 font-mono text-[9px] font-bold uppercase tracking-wider text-slate-500">
            <span>◀ LEFT</span>
            <span className="rounded bg-slate-950/85 px-1.5 py-0.5 text-[8.5px] text-slate-400">
              {alwaysAutoFire ? 'SLIDE TO AIM' : 'HOLD & SLIDE TO FIRE'}
            </span>
            <span>RIGHT ▶</span>
          </div>
        )}

        {/* Tactile thumb grip knob */}
        <div
          className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
          style={{
            left: `calc(${TRACK_INSET_PX}px + (100% - ${TRACK_INSET_PX * 2}px) * ${ratioFromAngle})`,
          }}
        >
          <div
            className={`flex h-8 w-10 items-center justify-center rounded-md border shadow-md transition-transform ${
              isAiming
                ? 'scale-105 border-red-400 bg-red-600 text-white shadow-red-600/40'
                : isActiveFire
                  ? 'border-red-500/80 bg-slate-800 text-red-400'
                  : 'border-slate-500 bg-slate-800 text-slate-200'
            }`}
          >
            <Crosshair className="h-4 w-4" />
          </div>
        </div>
      </div>
    </div>
  );
}
