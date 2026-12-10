import { Cpu, Flame, Snowflake, Sparkles, Wrench, Zap } from 'lucide-react';
import { getDirectiveConfig, MAX_DIRECTIVE_RANK } from '../../engine/config';
import type { DirectiveId } from '../../engine/types';

interface DirectiveModalProps {
  choices: readonly DirectiveId[];
  currentRanks: Record<DirectiveId, number>;
  pendingCount: number;
  onSelect: (directiveId: DirectiveId) => void;
}

function getDirectiveIcon(id: DirectiveId) {
  switch (id) {
    case 'ricochet':
      return Sparkles;
    case 'cryo':
      return Snowflake;
    case 'chain_arc':
      return Zap;
    case 'thermite':
      return Flame;
    case 'volatile_kills':
      return Cpu;
    case 'salvage_overclock':
      return Wrench;
  }
}

export function DirectiveModal({
  choices,
  currentRanks,
  pendingCount,
  onSelect,
}: DirectiveModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Collective Directive Tech Choice"
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/90 p-3 backdrop-blur-sm"
    >
      <div className="w-full max-w-[380px] rounded-xl border border-red-500/60 bg-slate-900 p-4 shadow-2xl shadow-red-950/60">
        <div className="text-center">
          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-red-400">
            BOSS MILESTONE REWARD {pendingCount > 1 ? `(${pendingCount} PENDING)` : ''}
          </div>
          <h2 className="mt-0.5 font-mono text-base font-extrabold uppercase tracking-wide text-slate-100">
            SELECT TECH DIRECTIVE
          </h2>
          <p className="mt-1 font-mono text-[10px] text-slate-400">
            Permanent weapon behavior upgrade · Stacks up to Rank {MAX_DIRECTIVE_RANK}
          </p>
        </div>

        <div className="mt-3.5 space-y-2">
          {choices.map((id) => {
            const cfg = getDirectiveConfig(id);
            const curRank = currentRanks[id] ?? 0;
            const nextRank = curRank + 1;
            const Icon = getDirectiveIcon(id);

            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelect(id)}
                className="flex w-full items-start gap-3 rounded-lg border border-slate-700 bg-slate-950/90 p-3 text-left transition hover:border-red-500 hover:bg-slate-800/90 active:scale-[0.99]"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-red-500/40 bg-red-500/15 text-red-400">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1 font-mono">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-100">
                      {cfg.name}
                    </span>
                    <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9.5px] font-extrabold text-amber-300">
                      {curRank === 0 ? 'NEW · R1' : `R${curRank} → R${nextRank}`}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[10px] leading-snug text-slate-300">
                    {cfg.description}
                  </p>
                  <div className="mt-1 text-[10px] font-bold text-red-400">
                    {cfg.rankEffect(nextRank)}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
