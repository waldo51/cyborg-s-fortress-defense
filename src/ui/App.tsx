import { useState } from 'react';
import { Award, Crosshair, Orbit, Play, Radio, RefreshCw, RotateCcw, Wrench } from 'lucide-react';
import { soundFX } from '../audio/soundFX';
import {
  DROP_UNIT_CONFIGS,
  getPlanetSectorForWave,
  getSectorControlPercent,
  STRATAGEM_MAX_CHARGE,
} from '../engine/config';
import {
  formatCompactNumber,
  getMissionEfficiencyRating,
  getUnclaimedDirectiveCount,
  isStratagemReady,
} from '../engine/selectors';
import type { DropUnitType, StratagemId } from '../engine/types';
import { AimSliderBar } from './components/AimSliderBar';
import { DefeatModal } from './components/DefeatModal';
import { DirectiveModal } from './components/DirectiveModal';
import { HUD } from './components/HUD';
import { SettingsModal } from './components/SettingsModal';
import { StratagemPanel } from './components/StratagemPanel';
import { UpgradeDrawer } from './components/UpgradeDrawer';
import { useGameLoop } from './hooks/useGameLoop';
import { usePointerAim } from './hooks/usePointerAim';

export function App() {
  const {
    canvasRef,
    transformRef,
    uiState,
    dispatch,
    soundMuted,
    toggleMute,
    storageFallback,
    waveBanner,
    exportSave,
    importSave,
    resetSave,
  } = useGameLoop();

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [stratagemOpen, setStratagemOpen] = useState(false);

  const pointerHandlers = usePointerAim({
    canvasRef,
    transformRef,
    dispatch,
    enabled: uiState.phase === 'playing',
  });

  const handleOpenSettings = () => {
    soundFX.unlock();
    if (uiState.phase === 'playing') {
      dispatch({ type: 'SET_PAUSED', payload: { paused: true } });
    }
    setSettingsOpen(true);
  };

  const handleDeployWave = () => {
    soundFX.unlock();
    dispatch({ type: 'START_WAVE' });
  };

  const handleAdvanceWave = () => {
    soundFX.unlock();
    dispatch({ type: 'ADVANCE_WAVE' });
  };

  const handleRetryWave = () => {
    soundFX.unlock();
    dispatch({ type: 'RETRY_WAVE' });
  };

  const handleDeployDrop = (dropType: DropUnitType) => {
    soundFX.unlock();
    dispatch({ type: 'DEPLOY_DROP', payload: { dropType } });
  };

  const handleOpenStratagem = () => {
    if (!isStratagemReady(uiState)) return;
    soundFX.unlock();
    soundFX.playVoxChirp();
    if (uiState.phase === 'playing') {
      dispatch({ type: 'SET_PAUSED', payload: { paused: true } });
    }
    setStratagemOpen(true);
  };

  const handleCastStratagem = (stratagemId: StratagemId, overcharged: boolean) => {
    setStratagemOpen(false);
    dispatch({
      type: 'CAST_STRATAGEM',
      payload: { stratagemId, overcharged },
    });
  };

  const handleCloseStratagem = () => {
    setStratagemOpen(false);
    if (uiState.phase === 'paused') {
      dispatch({ type: 'SET_PAUSED', payload: { paused: false } });
    }
  };

  const stratagemReady = isStratagemReady(uiState);
  const stratagemPct = Math.min(
    100,
    Math.round((uiState.stratagemCharge / STRATAGEM_MAX_CHARGE) * 100),
  );

  const unlockedDrops = uiState.dropSlots.filter((d) => d.isUnlocked);
  const activeSector = getPlanetSectorForWave(uiState.wave.currentWave);
  const sectorControlPct = getSectorControlPercent(uiState.wave.currentWave);
  const wallRatio =
    uiState.wall.maxHp > 0 ? uiState.wall.hp / uiState.wall.maxHp : 0;
  const missionGrade = getMissionEfficiencyRating(wallRatio);

  return (
    <div className="fixed inset-0 flex w-full select-none items-center justify-center overflow-hidden bg-[#05060A]">
      <div className="relative flex h-full w-full max-w-[460px] flex-col overflow-hidden bg-[#0B0D14] shadow-2xl shadow-black/90 sm:border-x sm:border-slate-800/90">
        {/* Subtle Automaton Terminal CRT Scanlines */}
        <div className="crt-scanlines pointer-events-none absolute inset-0 z-30" />
        {/* Zone 1: Top HUD Bar (56px) */}
        <HUD
          state={uiState}
          dispatch={dispatch}
          onOpenSettings={handleOpenSettings}
        />

        {/* Zone 2: Playfield Canvas (~65-70% viewport, touch-action: none) */}
        <main className="relative flex-1 overflow-hidden bg-[#090F1E]">
          <canvas
            ref={canvasRef}
            className="block h-full w-full touch-none"
            {...pointerHandlers}
          />

          {/* Non-blocking Wave Inbound Banner */}
          {waveBanner && uiState.phase === 'playing' && (
            <div className="pointer-events-none absolute inset-x-3 top-2.5 z-10 flex justify-center">
              <div className="rounded-md border border-red-500/60 bg-slate-950/90 px-3 py-1.5 text-center font-mono text-[10px] font-extrabold uppercase tracking-wider text-red-300 shadow-lg backdrop-blur">
                {waveBanner}
              </div>
            </div>
          )}

          {/* Collective Stratagem Charge & Terminal Trigger */}
          {uiState.phase === 'playing' && (
            <div className="pointer-events-none absolute right-2 top-11 z-10">
              <button
                type="button"
                disabled={!stratagemReady}
                onClick={handleOpenStratagem}
                aria-label={
                  stratagemReady
                    ? 'Open Stratagem Terminal'
                    : `Stratagem charging ${stratagemPct}%`
                }
                className={`clip-chamfer-sm pointer-events-auto relative flex min-w-[92px] flex-col items-end overflow-hidden border px-2 py-1 font-mono backdrop-blur transition ${
                  stratagemReady
                    ? 'animate-pulse border-amber-400 bg-red-950/90 text-amber-200 shadow-lg shadow-red-900/70 hover:bg-red-900 active:scale-95'
                    : 'border-slate-700/80 bg-slate-950/75 text-slate-400'
                }`}
              >
                <div
                  className={`pointer-events-none absolute inset-y-0 left-0 transition-[width] duration-150 ${
                    stratagemReady ? 'bg-amber-400/20' : 'bg-red-600/25'
                  }`}
                  style={{ width: `${stratagemPct}%` }}
                />
                <span className="relative z-10 flex items-center gap-1 text-[8.5px] font-black uppercase tracking-wider">
                  <Radio
                    className={`h-3 w-3 ${
                      stratagemReady ? 'text-amber-300' : 'text-red-400/70'
                    }`}
                  />
                  STRATAGEM
                </span>
                <span
                  className={`relative z-10 text-[9.5px] font-extrabold ${
                    stratagemReady ? 'text-amber-300' : 'text-slate-300'
                  }`}
                >
                  {stratagemReady ? 'READY — TAP' : `${stratagemPct}%`}
                </span>
              </button>
            </div>
          )}

          {/* Live Orbital Drop Dock (appears during active wave once any drop is unlocked) */}
          {uiState.phase === 'playing' && unlockedDrops.length > 0 && (
            <div className="pointer-events-none absolute inset-x-2 bottom-2 z-10 flex items-stretch justify-center gap-1.5">
              <button
                type="button"
                onClick={() => dispatch({ type: 'TOGGLE_AUTO_DEPLOY_DROPS' })}
                title="Auto-Deploy Orbital Drops on cooldown"
                className={`pointer-events-auto flex flex-col items-center justify-center rounded-lg border px-2 py-1 font-mono text-[8.5px] font-extrabold uppercase backdrop-blur transition ${
                  uiState.autoDeployDrops
                    ? 'border-emerald-500 bg-emerald-950/85 text-emerald-300 shadow-lg'
                    : 'border-slate-700/90 bg-slate-950/80 text-slate-400'
                }`}
              >
                <RefreshCw className="mb-0.5 h-3 w-3" />
                AUTO
              </button>
              {unlockedDrops.map((slot) => {
                const cfg =
                  DROP_UNIT_CONFIGS.find((c) => c.dropType === slot.dropType) ??
                  DROP_UNIT_CONFIGS[0];
                const isReady = slot.currentCooldownMs <= 0;
                const progressPct =
                  slot.cooldownMs > 0
                    ? Math.max(
                        0,
                        Math.min(100, (1 - slot.currentCooldownMs / slot.cooldownMs) * 100),
                      )
                    : 100;

                return (
                  <button
                    key={slot.dropType}
                    type="button"
                    disabled={!isReady}
                    onClick={() => handleDeployDrop(slot.dropType)}
                    className={`pointer-events-auto relative flex min-w-[74px] flex-col items-center overflow-hidden rounded-lg border px-2 py-1.5 font-mono backdrop-blur transition ${
                      isReady
                        ? 'border-red-500 bg-red-950/85 text-white shadow-lg shadow-red-900/60 hover:bg-red-900/90 active:scale-95'
                        : 'border-slate-700/90 bg-slate-950/80 text-slate-400'
                    }`}
                  >
                    <div
                      className={`pointer-events-none absolute inset-y-0 left-0 transition-[width] duration-150 ${
                        isReady ? 'bg-red-500/20' : 'bg-slate-700/30'
                      }`}
                      style={{ width: `${progressPct}%` }}
                    />
                    <span className="relative z-10 flex items-center gap-1 text-[9.5px] font-extrabold uppercase">
                      <Orbit
                        className={`h-3 w-3 ${isReady ? 'text-red-400' : 'text-slate-500'}`}
                      />
                      {cfg.shortName}
                    </span>
                    <span
                      className={`relative z-10 text-[9px] font-bold ${
                        isReady ? 'text-amber-300' : 'text-slate-400'
                      }`}
                    >
                      {isReady ? 'DROP READY' : `${Math.ceil(slot.currentCooldownMs / 1000)}s`}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Subtle Aim Bar prompt on Wave 1 before first shot */}
          {uiState.phase === 'playing' &&
            uiState.wave.currentWave === 1 &&
            uiState.stats.totalShotsFired === 0 && (
              <div className="pointer-events-none absolute inset-x-4 bottom-3 z-10 flex justify-center">
                <div className="flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-950/80 px-3 py-1 font-mono text-[10px] text-slate-300 backdrop-blur">
                  <Crosshair className="h-3 w-3 text-red-400" />
                  Slide the aim bar below to aim &amp; fire
                </div>
              </div>
            )}

          {/* Phase Overlays (leave UpgradeDrawer accessible below) */}
          {uiState.phase === 'idle' && (
            <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center p-4">
              <div className="clip-chamfer pointer-events-auto w-full max-w-[330px] border border-red-600/70 bg-[#0B0D14]/95 shadow-2xl shadow-red-950/60 backdrop-blur">
                <div className="hazard-stripe h-2 w-full border-b border-red-600/50" />
                <div className="p-4 text-center">
                  <div className="font-mono text-[9.5px] font-extrabold uppercase tracking-[0.22em] text-red-400">
                    {activeSector.sectorCode}
                  </div>
                  <h1 className="mt-1 font-mono text-lg font-black uppercase tracking-wider text-slate-100">
                    Cyborg’s Fortress Defense
                  </h1>
                  <div className="mt-1 inline-block border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest text-amber-300">
                    {activeSector.name}
                  </div>
                  <p className="mt-2 font-mono text-[10px] leading-snug text-slate-300">
                    {activeSector.dispatchQuote}
                  </p>

                  {/* Galactic Frontline Control Bar */}
                  <div className="mt-3 border border-slate-800 bg-black/50 p-2 font-mono">
                    <div className="flex items-center justify-between text-[9px] font-bold uppercase">
                      <span className="text-slate-400">SECTOR DEFENSE</span>
                      <span className="text-red-400">{sectorControlPct.toFixed(1)}%</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden bg-slate-900">
                      <div
                        className="h-full bg-red-600"
                        style={{ width: `${sectorControlPct}%` }}
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleDeployWave}
                    className="clip-chamfer-sm mt-3.5 flex w-full items-center justify-center gap-2 bg-red-600 px-4 py-3 font-mono text-xs font-black uppercase tracking-widest text-white shadow-lg shadow-red-950/70 transition hover:bg-red-500 active:scale-[0.98]"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    DEPLOY WAVE {uiState.wave.currentWave}
                  </button>
                </div>
              </div>
            </div>
          )}

          {uiState.phase === 'wave_clear' && (
            <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center p-4">
              <div className="clip-chamfer pointer-events-auto w-full max-w-[336px] border border-amber-500/60 bg-[#0B0D14]/95 shadow-2xl backdrop-blur">
                <div className="hazard-stripe flex items-center justify-between border-b border-amber-500/40 px-3 py-1 font-mono text-[9px] font-black uppercase tracking-widest text-amber-200">
                  <span>COLLECTIVE MISSION REPORT</span>
                  <span>{activeSector.name}</span>
                </div>
                <div className="p-4 text-center">
                  <div className="flex items-center justify-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center border border-amber-400/70 bg-amber-500/15 font-mono text-xl font-black text-amber-300">
                      {missionGrade.grade}
                    </div>
                    <div className="text-left font-mono">
                      <div className="flex items-center gap-1 text-xs font-black uppercase tracking-wider text-emerald-400">
                        <Award className="h-3.5 w-3.5" />
                        WAVE {uiState.wave.currentWave} SECURED
                      </div>
                      <div className="text-[9.5px] font-bold uppercase text-slate-300">
                        {missionGrade.label}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-1.5 border border-slate-800 bg-black/50 p-2 font-mono">
                    <div>
                      <div className="text-[8.5px] uppercase text-slate-400">Hostiles</div>
                      <div className="text-xs font-extrabold text-slate-100">
                        {uiState.wave.enemiesKilledThisWave}
                      </div>
                    </div>
                    <div>
                      <div className="text-[8.5px] uppercase text-slate-400">Quota Bonus</div>
                      <div className="flex items-center justify-center gap-0.5 text-xs font-extrabold text-amber-300">
                        <Wrench className="h-3 w-3" />+
                        {formatCompactNumber(uiState.wave.lastWaveClearBonus)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[8.5px] uppercase text-slate-400">Reclaimed</div>
                      <div className="text-xs font-extrabold text-amber-300">
                        +{formatCompactNumber(uiState.wave.scrapEarnedThisWave)}
                      </div>
                    </div>
                  </div>

                  {/* Galactic Frontline Progress */}
                  <div className="mt-2.5 border border-slate-800/90 bg-black/40 px-2.5 py-1.5 font-mono">
                    <div className="flex items-center justify-between text-[9px] font-bold uppercase">
                      <span className="text-slate-400">SECTOR CONTROL</span>
                      <span className="text-red-400">{sectorControlPct.toFixed(1)}%</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden bg-slate-900">
                      <div
                        className="h-full bg-red-600 transition-[width] duration-300"
                        style={{ width: `${sectorControlPct}%` }}
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleAdvanceWave}
                    className="clip-chamfer-sm mt-3.5 flex w-full items-center justify-center gap-2 bg-red-600 px-4 py-2.5 font-mono text-xs font-black uppercase tracking-widest text-white shadow-lg shadow-red-950/60 transition hover:bg-red-500 active:scale-[0.98]"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    DEPLOY WAVE {uiState.wave.currentWave + 1}
                  </button>
                </div>
              </div>
            </div>
          )}

          {uiState.phase === 'defeat' && (
            <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center">
              <DefeatModal state={uiState} onRetry={handleRetryWave} />
            </div>
          )}

          {uiState.phase === 'paused' && !settingsOpen && !stratagemOpen && (
            <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center p-4">
              <div className="pointer-events-auto w-full max-w-[300px] rounded-xl border border-slate-700 bg-slate-950/95 p-4 text-center shadow-2xl backdrop-blur">
                <h2 className="font-mono text-sm font-extrabold uppercase tracking-wider text-slate-100">
                  PROTOCOL SUSPENDED
                </h2>
                <p className="mt-1 font-mono text-[10px] text-slate-400">
                  Wave {uiState.wave.currentWave} paused. Resume defense or redeploy.
                </p>

                <div className="mt-3.5 space-y-2">
                  <button
                    type="button"
                    onClick={() =>
                      dispatch({ type: 'SET_PAUSED', payload: { paused: false } })
                    }
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 font-mono text-xs font-extrabold uppercase tracking-wider text-white hover:bg-red-500"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    RESUME DEFENSE
                  </button>
                  <button
                    type="button"
                    onClick={handleRetryWave}
                    className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 font-mono text-xs font-bold uppercase text-slate-200 hover:bg-slate-700"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    RESTART WAVE {uiState.wave.currentWave}
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>

        {/* Dedicated Thumb Aim Slider directly below the wall */}
        <AimSliderBar
          aimAngleRad={uiState.aim.aimAngleRad}
          isAiming={uiState.aim.isAiming}
          alwaysAutoFire={uiState.aim.alwaysAutoFire}
          isPlaying={uiState.phase === 'playing'}
          dispatch={dispatch}
        />

        {/* Zone 3: Thumb-Accessible Bottom Upgrade Console */}
        <UpgradeDrawer state={uiState} dispatch={dispatch} />

        {/* Collective Directive Choice Modal (every 5 boss waves) */}
        {uiState.pendingDirectiveChoices &&
          uiState.pendingDirectiveChoices.length > 0 &&
          uiState.phase !== 'playing' &&
          !settingsOpen && (
            <DirectiveModal
              choices={uiState.pendingDirectiveChoices}
              currentRanks={uiState.directives}
              pendingCount={getUnclaimedDirectiveCount(
                uiState.wave.highestWave,
                uiState.directivesClaimedCount,
              )}
              onSelect={(directiveId) =>
                dispatch({ type: 'CHOOSE_DIRECTIVE', payload: { directiveId } })
              }
            />
          )}

        {/* Collective Stratagem Terminal Modal */}
        {stratagemOpen && (
          <StratagemPanel
            onCast={handleCastStratagem}
            onClose={handleCloseStratagem}
          />
        )}

        {/* Settings / Telemetry / Backup Modal */}
        {settingsOpen && (
          <SettingsModal
            state={uiState}
            soundMuted={soundMuted}
            storageFallback={storageFallback}
            onToggleMute={toggleMute}
            onExportSave={exportSave}
            onImportSave={importSave}
            onResetSave={resetSave}
            onClose={() => setSettingsOpen(false)}
          />
        )}
      </div>
    </div>
  );
}
