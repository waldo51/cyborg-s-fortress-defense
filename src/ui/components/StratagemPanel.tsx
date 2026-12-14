import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Flame,
  Radio,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { soundFX } from '../../audio/soundFX';
import { getStratagemConfig, STRATAGEM_CONFIGS } from '../../engine/config';
import { evaluateStratagemCode } from '../../engine/selectors';
import type { StratagemArrow, StratagemId } from '../../engine/types';

interface StratagemPanelProps {
  onCast: (stratagemId: StratagemId, overcharged: boolean) => void;
  onClose: () => void;
}

const ARROW_SYMBOL: Record<StratagemArrow, string> = {
  U: '↑',
  D: '↓',
  L: '←',
  R: '→',
};

function renderStratagemIcon(id: StratagemId) {
  switch (id) {
    case 'orbital_barrage':
      return <Flame className="h-4 w-4 text-red-400" />;
    case 'jammer_emp':
      return <Radio className="h-4 w-4 text-sky-400" />;
    case 'gunship_sweep':
      return <Zap className="h-4 w-4 text-amber-400" />;
  }
}

export function StratagemPanel({ onCast, onClose }: StratagemPanelProps) {
  const [selectedId, setSelectedId] = useState<StratagemId>('orbital_barrage');
  const [entered, setEntered] = useState<StratagemArrow[]>([]);
  const [errorFlash, setErrorFlash] = useState(false);

  const selectedConfig = getStratagemConfig(selectedId);

  const handleSelectStratagem = (id: StratagemId) => {
    setSelectedId(id);
    setEntered([]);
    setErrorFlash(false);
  };

  const handleArrowInput = useCallback(
    (arrow: StratagemArrow) => {
      soundFX.unlock();
      const next = [...entered, arrow];
      const verdict = evaluateStratagemCode(selectedId, next);
      if (verdict === 'matched') {
        soundFX.playCodeSuccess();
        setEntered(next);
        onCast(selectedId, true);
        return;
      }
      if (verdict === 'incomplete') {
        soundFX.playCodeStep(next.length - 1);
        setEntered(next);
        setErrorFlash(false);
        return;
      }
      soundFX.playCodeError();
      setEntered([]);
      setErrorFlash(true);
    },
    [entered, onCast, selectedId],
  );

  useEffect(() => {
    if (!errorFlash) return;
    const timer = setTimeout(() => setErrorFlash(false), 260);
    return () => clearTimeout(timer);
  }, [errorFlash]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      const keyMap: Record<string, StratagemArrow> = {
        ArrowUp: 'U',
        w: 'U',
        W: 'U',
        ArrowDown: 'D',
        s: 'D',
        S: 'D',
        ArrowLeft: 'L',
        a: 'L',
        A: 'L',
        ArrowRight: 'R',
        d: 'R',
        D: 'R',
      };
      const arrow = keyMap[e.key];
      if (arrow) {
        e.preventDefault();
        handleArrowInput(arrow);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleArrowInput, onClose]);

  return (
    <div
      role="dialog"
      aria-label="Collective Stratagem Terminal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm"
    >
      <div className="clip-chamfer w-full max-w-[380px] border border-red-600/80 bg-[#0B0D14] shadow-2xl shadow-red-950/70">
        {/* Hazard stripe header */}
        <div className="hazard-stripe flex items-center justify-between border-b border-red-600/60 px-3 py-1.5">
          <div className="font-mono text-[10px] font-black uppercase tracking-[0.18em] text-amber-200">
            COLLECTIVE STRATAGEM TERMINAL
          </div>
          <button
            type="button"
            aria-label="Close stratagem terminal"
            onClick={onClose}
            className="flex h-6 w-6 items-center justify-center border border-slate-700 bg-slate-900/90 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="space-y-2.5 p-3">
          {/* Stratagem selector cards */}
          <div className="grid grid-cols-3 gap-1.5">
            {STRATAGEM_CONFIGS.map((cfg) => {
              const isSelected = cfg.id === selectedId;
              return (
                <button
                  key={cfg.id}
                  type="button"
                  onClick={() => handleSelectStratagem(cfg.id)}
                  className={`clip-chamfer-sm flex flex-col items-center border px-1.5 py-2 font-mono transition ${
                    isSelected
                      ? 'border-red-500 bg-red-950/60 text-white shadow-inner shadow-red-900/50'
                      : 'border-slate-800 bg-slate-950/80 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  {renderStratagemIcon(cfg.id)}
                  <span className="mt-1 text-[10px] font-extrabold uppercase tracking-wide">
                    {cfg.shortName}
                  </span>
                  <span className="mt-0.5 text-[9.5px] tracking-widest text-amber-300/90">
                    {cfg.code.map((c) => ARROW_SYMBOL[c]).join(' ')}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Active Stratagem details & live code progress */}
          <div
            className={`border p-2.5 font-mono transition-colors ${
              errorFlash
                ? 'border-red-500 bg-red-950/50'
                : 'border-slate-800 bg-black/60'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black uppercase tracking-wide text-slate-100">
                {selectedConfig.name}
              </span>
              <span className="border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[8.5px] font-bold uppercase text-amber-300">
                WAVE PAUSED
              </span>
            </div>
            <p className="mt-1 text-[10px] leading-snug text-slate-300">
              <span className="font-bold text-slate-100">Quick:</span>{' '}
              {selectedConfig.standardSummary}
            </p>
            <p className="mt-0.5 text-[10px] leading-snug text-amber-300/95">
              <span className="font-bold text-amber-200">Overcharge:</span>{' '}
              {selectedConfig.overchargeSummary}
            </p>

            {/* 4-Arrow Sequence Readout */}
            <div className="mt-2.5 flex items-center justify-center gap-2">
              {selectedConfig.code.map((arrow, idx) => {
                const isMatched = idx < entered.length;
                const isNext = idx === entered.length;
                return (
                  <div
                    key={`${selectedId}-${idx}`}
                    className={`flex h-9 w-9 items-center justify-center border font-mono text-base font-black transition ${
                      isMatched
                        ? 'border-emerald-400 bg-emerald-500/25 text-emerald-300'
                        : errorFlash
                          ? 'border-red-500 bg-red-600/30 text-red-200'
                          : isNext
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-slate-700 bg-slate-900 text-slate-400'
                    }`}
                  >
                    {ARROW_SYMBOL[arrow]}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Action Split: 1-Tap Quick Cast vs Optional 4-Arrow Overcharge D-Pad */}
          <div className="grid grid-cols-1 gap-2">
            <button
              type="button"
              onClick={() => {
                soundFX.unlock();
                onCast(selectedId, false);
              }}
              className="clip-chamfer-sm flex w-full items-center justify-center gap-1.5 border border-red-500/70 bg-red-600/90 px-3 py-2 font-mono text-[11px] font-black uppercase tracking-widest text-white transition hover:bg-red-500 active:scale-[0.98]"
            >
              QUICK CAST — STANDARD
            </button>

            <div className="border border-amber-500/35 bg-slate-950/90 p-2">
              <div className="mb-1.5 flex items-center justify-center gap-1 font-mono text-[9.5px] font-extrabold uppercase tracking-widest text-amber-300">
                <Sparkles className="h-3 w-3" />
                INPUT CODE FOR OVERCHARGE (+25% REFUND)
              </div>
              <div className="mx-auto grid max-w-[210px] grid-cols-3 gap-1.5">
                <div />
                <button
                  type="button"
                  aria-label="Arrow Up"
                  onClick={() => handleArrowInput('U')}
                  className="flex h-12 items-center justify-center border border-slate-700 bg-slate-900 text-slate-100 transition hover:border-amber-400 hover:bg-slate-800 active:scale-95 active:bg-amber-500/20"
                >
                  <ArrowUp className="h-5 w-5" />
                </button>
                <div />
                <button
                  type="button"
                  aria-label="Arrow Left"
                  onClick={() => handleArrowInput('L')}
                  className="flex h-12 items-center justify-center border border-slate-700 bg-slate-900 text-slate-100 transition hover:border-amber-400 hover:bg-slate-800 active:scale-95 active:bg-amber-500/20"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  aria-label="Arrow Down"
                  onClick={() => handleArrowInput('D')}
                  className="flex h-12 items-center justify-center border border-slate-700 bg-slate-900 text-slate-100 transition hover:border-amber-400 hover:bg-slate-800 active:scale-95 active:bg-amber-500/20"
                >
                  <ArrowDown className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  aria-label="Arrow Right"
                  onClick={() => handleArrowInput('R')}
                  className="flex h-12 items-center justify-center border border-slate-700 bg-slate-900 text-slate-100 transition hover:border-amber-400 hover:bg-slate-800 active:scale-95 active:bg-amber-500/20"
                >
                  <ArrowRight className="h-5 w-5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
