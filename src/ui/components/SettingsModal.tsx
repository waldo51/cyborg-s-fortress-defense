import { useState } from 'react';
import {
  Check,
  Database,
  Download,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type { GameAction, GameState } from '../../engine/types';

interface SettingsModalProps {
  state: GameState;
  soundMuted: boolean;
  storageFallback: boolean;
  dispatch: (action: GameAction) => void;
  onToggleMute: () => void;
  onExportSave: () => string;
  onImportSave: (json: string) => boolean;
  onResetSave: () => Promise<void>;
  onClose: () => void;
}

export function SettingsModal({
  state,
  soundMuted,
  storageFallback,
  dispatch,
  onToggleMute,
  onExportSave,
  onImportSave,
  onResetSave,
  onClose,
}: SettingsModalProps) {
  const [importText, setImportText] = useState('');
  const [showImport, setShowImport] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleExport = async () => {
    const json = onExportSave();
    try {
      await navigator.clipboard.writeText(json);
      setStatusMessage('Save JSON copied to clipboard.');
    } catch {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'cyborgs-fortress-defense-save.json';
      a.click();
      URL.revokeObjectURL(url);
      setStatusMessage('Save JSON downloaded.');
    }
  };

  const handleImportSubmit = () => {
    const ok = onImportSave(importText.trim());
    if (ok) {
      setStatusMessage('Collective save data restored.');
      setImportText('');
      setShowImport(false);
    } else {
      setStatusMessage('Invalid save JSON format.');
    }
  };

  const handleReset = async () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    await onResetSave();
    setConfirmReset(false);
    setStatusMessage('All progress purged.');
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Collective Settings"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-[380px] rounded-xl border border-slate-700 bg-slate-900 p-4 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <div>
            <h2 className="font-mono text-sm font-extrabold uppercase tracking-wider text-slate-100">
              COLLECTIVE PROTOCOLS
            </h2>
            <p className="font-mono text-[10px] text-slate-400">
              Cyborg’s Fortress Defense · Offline PWA
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-700 bg-slate-800 text-slate-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 space-y-2.5">
          {/* Aim Mode */}
          <button
            type="button"
            onClick={() => dispatch({ type: 'TOGGLE_AUTO_FIRE' })}
            className="flex w-full items-center justify-between rounded-lg border border-slate-700/80 bg-slate-950/70 px-3 py-2.5 font-mono text-xs"
          >
            <span className="flex items-center gap-2 text-slate-200">
              <Zap className="h-4 w-4 text-red-400" />
              Aim Mode
            </span>
            <span
              className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                state.aim.alwaysAutoFire
                  ? 'bg-red-500/20 text-red-300'
                  : 'bg-slate-800 text-slate-300'
              }`}
            >
              {state.aim.alwaysAutoFire ? 'Always Auto-Fire' : 'Hold-to-Fire'}
            </span>
          </button>

          {/* Audio Toggle */}
          <button
            type="button"
            onClick={onToggleMute}
            className="flex w-full items-center justify-between rounded-lg border border-slate-700/80 bg-slate-950/70 px-3 py-2.5 font-mono text-xs"
          >
            <span className="flex items-center gap-2 text-slate-200">
              {soundMuted ? (
                <VolumeX className="h-4 w-4 text-slate-500" />
              ) : (
                <Volume2 className="h-4 w-4 text-emerald-400" />
              )}
              Synth Audio FX
            </span>
            <span
              className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                soundMuted
                  ? 'bg-slate-800 text-slate-400'
                  : 'bg-emerald-500/20 text-emerald-300'
              }`}
            >
              {soundMuted ? 'Muted' : 'Active'}
            </span>
          </button>

          {/* Lifetime Telemetry */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 font-mono">
            <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Collective Telemetry
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              <div className="flex justify-between">
                <span className="text-slate-400">Highest Wave</span>
                <span className="font-bold text-slate-100">{state.wave.highestWave}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Terminations</span>
                <span className="font-bold text-slate-100">
                  {state.stats.lifetimeKills.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Scrap Earned</span>
                <span className="font-bold text-amber-300">
                  {state.stats.lifetimeScrapEarned.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Damage Dealt</span>
                <span className="font-bold text-red-300">
                  {state.stats.totalDamageDealt.toLocaleString()}
                </span>
              </div>
              <div className="col-span-2 flex justify-between border-t border-slate-800/80 pt-1">
                <span className="text-slate-400">Orbital Drops Deployed</span>
                <span className="font-bold text-red-400">
                  {state.stats.totalDropsDeployed.toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          {/* Persistence Status + JSON Export/Import */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 font-mono">
            <div className="mb-2 flex items-center justify-between text-[10px]">
              <span className="flex items-center gap-1.5 font-bold uppercase text-slate-400">
                <Database className="h-3.5 w-3.5 text-slate-400" />
                Local Storage
              </span>
              <span
                className={
                  storageFallback ? 'text-amber-400 font-bold' : 'text-emerald-400 font-bold'
                }
              >
                {storageFallback ? 'Memory Fallback' : 'IndexedDB Active'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleExport()}
                className="flex items-center justify-center gap-1.5 rounded border border-slate-700 bg-slate-800 py-1.5 text-[11px] font-bold text-slate-200 hover:bg-slate-700"
              >
                <Download className="h-3.5 w-3.5" />
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => setShowImport((v) => !v)}
                className="flex items-center justify-center gap-1.5 rounded border border-slate-700 bg-slate-800 py-1.5 text-[11px] font-bold text-slate-200 hover:bg-slate-700"
              >
                <Upload className="h-3.5 w-3.5" />
                Import JSON
              </button>
            </div>

            {showImport && (
              <div className="mt-2 space-y-1.5">
                <textarea
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  rows={3}
                  placeholder="Paste exported JSON save here..."
                  className="w-full rounded border border-slate-700 bg-slate-900 p-2 font-mono text-[10px] text-slate-200 focus:border-red-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleImportSubmit}
                  className="flex w-full items-center justify-center gap-1 rounded bg-emerald-600 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-500"
                >
                  <Check className="h-3.5 w-3.5" />
                  Apply Imported Save
                </button>
              </div>
            )}
          </div>

          {statusMessage && (
            <p className="text-center font-mono text-[11px] text-amber-300">
              {statusMessage}
            </p>
          )}

          {/* Reset Save */}
          <button
            type="button"
            onClick={() => void handleReset()}
            className={`flex w-full items-center justify-center gap-1.5 rounded-lg border py-2 font-mono text-xs font-bold uppercase transition ${
              confirmReset
                ? 'border-red-500 bg-red-600 text-white'
                : 'border-red-900/80 bg-red-950/40 text-red-400 hover:bg-red-950/70'
            }`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            {confirmReset ? 'Tap Again to Confirm Purge' : 'Reset Collective Progress'}
          </button>
        </div>
      </div>
    </div>
  );
}
