import { FastForward, Pause, Play, Settings, Shield, Wrench } from 'lucide-react';
import { formatCompactNumber, getWaveProgressRatio } from '../../engine/selectors';
import type { GameAction, GameState } from '../../engine/types';

interface HUDProps {
  state: GameState;
  dispatch: (action: GameAction) => void;
  onOpenSettings: () => void;
}

export function HUD({ state, dispatch, onOpenSettings }: HUDProps) {
  const hpRatio = state.wall.maxHp > 0 ? Math.max(0, state.wall.hp / state.wall.maxHp) : 0;
  const waveProgress = getWaveProgressRatio(state);
  const isPlaying = state.phase === 'playing';
  const isPaused = state.phase === 'paused';

  const hpBarColor =
    hpRatio > 0.55
      ? 'bg-emerald-500'
      : hpRatio > 0.25
        ? 'bg-amber-500'
        : 'bg-red-500';

  return (
    <header
      className="relative z-20 shrink-0 border-b border-slate-700/80 bg-slate-950/95 backdrop-blur"
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
    >
      <div className="flex h-14 items-center justify-between gap-2 px-2.5">
        {/* Wave Counter + Progress */}
        <div className="flex min-w-[74px] flex-col justify-center">
          <div className="flex items-baseline gap-1.5">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-red-400">
              WAVE
            </span>
            <span className="font-mono text-base font-extrabold leading-none text-slate-100">
              {String(state.wave.currentWave).padStart(2, '0')}
            </span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-red-500 transition-[width] duration-150"
              style={{ width: `${Math.round(waveProgress * 100)}%` }}
            />
          </div>
        </div>

        {/* Fabricator Wall Segmented Integrity Bar */}
        <div className="flex flex-1 flex-col justify-center">
          <div className="flex items-center justify-between font-mono text-[10px] leading-none">
            <span className="flex items-center gap-1 font-semibold uppercase tracking-wider text-slate-300">
              <Shield className="h-3 w-3 text-red-400" />
              WALL
            </span>
            <span className="font-bold text-slate-100">
              {formatCompactNumber(Math.ceil(state.wall.hp))}/
              {formatCompactNumber(state.wall.maxHp)}
            </span>
          </div>
          <div className="relative mt-1 h-2.5 w-full overflow-hidden rounded-sm border border-slate-700 bg-slate-900">
            <div
              className={`h-full transition-[width] duration-100 ${hpBarColor}`}
              style={{ width: `${Math.round(hpRatio * 100)}%` }}
            />
            <div className="pointer-events-none absolute inset-0 grid grid-cols-5">
              <div className="border-r border-slate-950/70" />
              <div className="border-r border-slate-950/70" />
              <div className="border-r border-slate-950/70" />
              <div className="border-r border-slate-950/70" />
              <div />
            </div>
          </div>
        </div>

        {/* Scrap Currency Gauge */}
        <div className="flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 font-mono">
          <Wrench className="h-3.5 w-3.5 text-amber-400" />
          <span className="text-xs font-extrabold text-amber-300">
            {formatCompactNumber(state.scrap)}
          </span>
        </div>

        {/* Speed & Pause / Settings Controls */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => dispatch({ type: 'TOGGLE_SPEED' })}
            aria-label={`Game speed ${state.speedMultiplier}x`}
            className={`flex h-8 min-w-[38px] items-center justify-center gap-0.5 rounded-md border font-mono text-xs font-bold transition ${
              state.speedMultiplier === 5
                ? 'border-red-500 bg-red-600/30 text-red-200 shadow-sm shadow-red-900/60'
                : state.speedMultiplier === 3
                  ? 'border-orange-500/80 bg-orange-500/20 text-orange-300'
                  : state.speedMultiplier === 2
                    ? 'border-amber-500/80 bg-amber-500/20 text-amber-300'
                    : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <FastForward className="h-3 w-3" />
            {state.speedMultiplier}x
          </button>

          {(isPlaying || isPaused) && (
            <button
              type="button"
              onClick={() =>
                dispatch({ type: 'SET_PAUSED', payload: { paused: isPlaying } })
              }
              aria-label={isPlaying ? 'Pause wave' : 'Resume wave'}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-700"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open settings"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-700"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
