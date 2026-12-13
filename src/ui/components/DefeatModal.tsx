import { RotateCcw, ShieldAlert, Wrench } from 'lucide-react';
import type { GameState } from '../../engine/types';

interface DefeatModalProps {
  state: GameState;
  onRetry: () => void;
}

export function DefeatModal({ state, onRetry }: DefeatModalProps) {
  return (
    <div className="clip-chamfer pointer-events-auto mx-4 w-full max-w-[330px] border border-red-600/80 bg-[#0B0D14]/95 text-center shadow-2xl shadow-red-950/70 backdrop-blur">
      <div className="hazard-stripe h-2 w-full border-b border-red-600/60" />
      <div className="p-4">
        <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center border border-red-500/60 bg-red-500/15 text-red-400">
          <ShieldAlert className="h-5 w-5" />
        </div>
        <h2 className="font-mono text-sm font-black uppercase tracking-widest text-red-400">
          FABRICATOR BREACHED
        </h2>
        <p className="mt-1 font-mono text-[10.5px] leading-relaxed text-slate-300">
          RECYCLING SCRAP FOR NEXT ITERATION
        </p>

        <div className="mt-3 grid grid-cols-2 gap-2 border border-slate-800 bg-black/50 p-2.5 font-mono">
          <div>
            <div className="text-[10px] uppercase text-slate-400">Hostiles Down</div>
            <div className="text-sm font-extrabold text-slate-100">
              {state.wave.enemiesKilledThisWave}/{state.wave.totalEnemiesInWave}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-slate-400">Consolation</div>
            <div className="flex items-center justify-center gap-1 text-sm font-extrabold text-amber-300">
              <Wrench className="h-3.5 w-3.5" />+{state.wave.lastConsolationScrap}
            </div>
          </div>
        </div>

        <p className="mt-2 font-mono text-[10px] text-slate-400">
          100% of kill Scrap retained ({state.wave.scrapEarnedThisWave} total this wave).
          Upgrade below before redeploying.
        </p>

        <button
          type="button"
          onClick={onRetry}
          className="clip-chamfer-sm mt-3 flex w-full items-center justify-center gap-2 bg-red-600 px-4 py-2.5 font-mono text-xs font-black uppercase tracking-widest text-white shadow-lg shadow-red-950/60 transition hover:bg-red-500 active:scale-[0.98]"
        >
          <RotateCcw className="h-4 w-4" />
          REBUILD &amp; RETRY PROTOCOL
        </button>
      </div>
    </div>
  );
}
