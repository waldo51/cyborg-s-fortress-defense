import { useState } from 'react';
import {
  Bot,
  Crosshair,
  Flame,
  Lock,
  Orbit,
  RefreshCw,
  Rocket,
  Shield,
  Sparkles,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  DIRECTIVE_CONFIGS,
  DROP_UNIT_CONFIGS,
  MAX_UPGRADE_LEVEL,
  MULTI_SHOT_TIERS,
  TURRET_ARCHETYPES,
  TURRET_EVOLUTION_REQUIRED_LEVEL,
  TURRET_EVOLUTIONS,
} from '../../engine/config';
import {
  canEvolveTurret,
  computeDropUnitCombatStats,
  formatCompactNumber,
  getDropUnlockCost,
  getDropUpgradeCost,
  getMainTowerSingleCost,
  getNextMultiShotTierLabel,
  getTurretSingleCost,
  getTurretUnlockCost,
  getWallSingleCost,
  isDropWaveUnlocked,
  isTurretWaveUnlocked,
  previewBulkCost,
} from '../../engine/selectors';
import type {
  DropUnitType,
  GameAction,
  GameState,
  MainTowerUpgradeStat,
  TurretPriority,
  TurretSlotIndex,
  TurretUpgradeStat,
  WallUpgradeStat,
} from '../../engine/types';

type DrawerTab = 'grunt' | 'units' | 'drops' | 'wall';
type BulkCount = 1 | 5 | 10;

interface UpgradeDrawerProps {
  state: GameState;
  dispatch: (action: GameAction) => void;
}

const PRIORITY_CYCLE: readonly TurretPriority[] = [
  'nearest_to_wall',
  'lowest_hp',
  'highest_hp',
];

const PRIORITY_LABELS: Record<TurretPriority, string> = {
  nearest_to_wall: 'NEAR',
  lowest_hp: 'LOW HP',
  highest_hp: 'HIGH HP',
};

const BULK_CYCLE: readonly BulkCount[] = [1, 5, 10];

function getNextPriority(current: TurretPriority): TurretPriority {
  const idx = PRIORITY_CYCLE.indexOf(current);
  return PRIORITY_CYCLE[(idx + 1) % PRIORITY_CYCLE.length] ?? 'nearest_to_wall';
}

export function UpgradeDrawer({ state, dispatch }: UpgradeDrawerProps) {
  const [activeTab, setActiveTab] = useState<DrawerTab>('grunt');
  const [bulkCount, setBulkCount] = useState<BulkCount>(1);

  const cycleBulk = () => {
    const idx = BULK_CYCLE.indexOf(bulkCount);
    setBulkCount(BULK_CYCLE[(idx + 1) % BULK_CYCLE.length] ?? 1);
  };

  const buyMain = (stat: MainTowerUpgradeStat) => {
    dispatch({ type: 'UPGRADE_MAIN_TOWER', payload: { stat, count: bulkCount } });
  };

  const buyWall = (stat: WallUpgradeStat) => {
    dispatch({ type: 'UPGRADE_WALL', payload: { stat, count: bulkCount } });
  };

  const buyTurret = (slotIndex: TurretSlotIndex, stat: TurretUpgradeStat) => {
    dispatch({
      type: 'UPGRADE_TURRET',
      payload: { slotIndex, stat, count: bulkCount },
    });
  };

  const buyDropUpgrade = (dropType: DropUnitType) => {
    dispatch({ type: 'UPGRADE_DROP', payload: { dropType, count: bulkCount } });
  };

  const renderCostBadge = (cost: number | null, suffix?: string) => {
    if (cost === null) {
      return (
        <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-400">
          MAX
        </span>
      );
    }
    const canAfford = state.scrap >= cost;
    return (
      <span
        className={`flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[10px] font-extrabold ${
          canAfford
            ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/50'
            : 'bg-slate-800/90 text-slate-500'
        }`}
      >
        <Wrench className="h-2.5 w-2.5 shrink-0" />
        {formatCompactNumber(cost)}
        {suffix ? <span className="text-[8.5px] opacity-80">{suffix}</span> : null}
      </span>
    );
  };

  const mainUpgradeRows: Array<{
    stat: MainTowerUpgradeStat;
    label: string;
    value: string;
    subtext: string;
    currentLevel: number;
    maxLevel: number;
  }> = [
    {
      stat: 'damage',
      label: 'Laser Damage',
      value: `${formatCompactNumber(state.mainTower.damage)}`,
      subtext: `Lv.${state.mainTower.damageLevel}/${MAX_UPGRADE_LEVEL}`,
      currentLevel: state.mainTower.damageLevel,
      maxLevel: MAX_UPGRADE_LEVEL,
    },
    {
      stat: 'fireRate',
      label: 'Blaster Speed',
      value: `${(1000 / state.mainTower.cooldownMs).toFixed(1)}/s`,
      subtext: `Lv.${state.mainTower.fireRateLevel}/${MAX_UPGRADE_LEVEL} (${state.mainTower.cooldownMs}ms)`,
      currentLevel: state.mainTower.fireRateLevel,
      maxLevel: MAX_UPGRADE_LEVEL,
    },
    {
      stat: 'speed',
      label: 'Bolt Velocity',
      value: `${formatCompactNumber(state.mainTower.projectileSpeed)}`,
      subtext: `Lv.${state.mainTower.speedLevel}/${MAX_UPGRADE_LEVEL}`,
      currentLevel: state.mainTower.speedLevel,
      maxLevel: MAX_UPGRADE_LEVEL,
    },
    {
      stat: 'crit',
      label: 'Crit Optics',
      value: `${(state.mainTower.critChance * 100).toFixed(0)}% · ${state.mainTower.critMultiplier.toFixed(2)}x`,
      subtext: `Lv.${state.mainTower.critLevel}/${MAX_UPGRADE_LEVEL}`,
      currentLevel: state.mainTower.critLevel,
      maxLevel: MAX_UPGRADE_LEVEL,
    },
    {
      stat: 'multiShot',
      label: 'Multi-Shot / Pierce',
      value: `${state.mainTower.projectileCount}x / P${state.mainTower.pierceCount}`,
      subtext:
        getNextMultiShotTierLabel(state.mainTower.multiShotLevel) ??
        'All 10 tiers installed',
      currentLevel: state.mainTower.multiShotLevel,
      maxLevel: MULTI_SHOT_TIERS.length,
    },
  ];

  const wallUpgradeRows: Array<{
    stat: WallUpgradeStat;
    label: string;
    value: string;
    subtext: string;
    currentLevel: number;
  }> = [
    {
      stat: 'maxHp',
      label: 'Max Integrity',
      value: `${formatCompactNumber(state.wall.maxHp)} HP`,
      subtext: `Lv.${state.wall.levelHp}/${MAX_UPGRADE_LEVEL}`,
      currentLevel: state.wall.levelHp,
    },
    {
      stat: 'armor',
      label: 'Reinforced Plating',
      value: `-${state.wall.armor} dmg`,
      subtext: `Lv.${state.wall.levelArmor}/${MAX_UPGRADE_LEVEL} (60% cap)`,
      currentLevel: state.wall.levelArmor,
    },
    {
      stat: 'regen',
      label: 'Nanite Auto-Repair',
      value: `${state.wall.hpRegenPerSec.toFixed(1)}/s`,
      subtext: `Lv.${state.wall.levelRegen}/${MAX_UPGRADE_LEVEL}`,
      currentLevel: state.wall.levelRegen,
    },
  ];

  const unlockedUnitCount = state.turretSlots.filter((s) => s.isUnlocked).length;
  const unlockedDropCount = state.dropSlots.filter((d) => d.isUnlocked).length;

  return (
    <section
      aria-label="Fabricator Upgrade Console"
      className="relative z-20 flex h-[26dvh] min-h-[176px] max-h-[240px] shrink-0 flex-col border-t border-slate-700/80 bg-slate-950/95"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      {/* Segmented 4-Tab Strip + Bulk Buy & Auto-Fire Controls */}
      <div className="flex shrink-0 items-center justify-between gap-1 border-b border-slate-800 px-2 py-1.5">
        <div className="grid flex-1 grid-cols-4 gap-0.5 rounded-md bg-slate-900 p-0.5">
          <button
            type="button"
            onClick={() => setActiveTab('grunt')}
            className={`flex items-center justify-center gap-0.5 rounded py-1 font-mono text-[10px] font-bold uppercase transition ${
              activeTab === 'grunt'
                ? 'bg-red-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Crosshair className="h-3 w-3 shrink-0" />
            Grunt
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('units')}
            className={`flex items-center justify-center gap-0.5 rounded py-1 font-mono text-[10px] font-bold uppercase transition ${
              activeTab === 'units'
                ? 'bg-red-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Bot className="h-3 w-3 shrink-0" />
            {unlockedUnitCount}/6
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('drops')}
            className={`flex items-center justify-center gap-0.5 rounded py-1 font-mono text-[10px] font-bold uppercase transition ${
              activeTab === 'drops'
                ? 'bg-red-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Orbit className="h-3 w-3 shrink-0" />
            {unlockedDropCount}/4
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('wall')}
            className={`flex items-center justify-center gap-0.5 rounded py-1 font-mono text-[10px] font-bold uppercase transition ${
              activeTab === 'wall'
                ? 'bg-red-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Shield className="h-3 w-3 shrink-0" />
            Wall
          </button>
        </div>

        <button
          type="button"
          onClick={cycleBulk}
          className="flex shrink-0 flex-col items-center justify-center rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono leading-tight hover:border-amber-400/60"
          title="Upgrade purchase quantity per tap (1x / 5x / 10x)"
        >
          <span className="text-[7px] font-bold uppercase tracking-wider text-slate-400">
            BUY
          </span>
          <span className="text-[10px] font-extrabold text-amber-300">×{bulkCount}</span>
        </button>
      </div>

      {/* Scrollable Upgrade Body */}
      <div className="flex-1 overflow-y-auto px-2 py-1.5">
        {activeTab === 'grunt' && (
          <div className="space-y-1.5">
            {DIRECTIVE_CONFIGS.some((d) => (state.directives[d.id] ?? 0) > 0) && (
              <div className="flex flex-wrap items-center gap-1 rounded-md border border-red-900/50 bg-red-950/25 px-2 py-1">
                {DIRECTIVE_CONFIGS.filter((d) => (state.directives[d.id] ?? 0) > 0).map(
                  (d) => (
                    <span
                      key={d.id}
                      className="rounded bg-red-500/20 px-1.5 py-0.5 font-mono text-[8.5px] font-extrabold text-red-300"
                    >
                      {d.shortTag} R{state.directives[d.id]}
                    </span>
                  ),
                )}
              </div>
            )}
            <div className="grid grid-cols-2 gap-1.5">
              {mainUpgradeRows.map((row, idx) => {
                const singleCost = getMainTowerSingleCost(row.stat, row.currentLevel);
                const bulk = previewBulkCost(
                  row.currentLevel,
                  row.maxLevel,
                  bulkCount,
                  (lvl) => getMainTowerSingleCost(row.stat, lvl),
                );
                const displayCost =
                  bulk && state.scrap >= bulk.totalCost ? bulk.totalCost : singleCost;
                const suffix =
                  bulk && bulk.levelsBought > 1 && state.scrap >= bulk.totalCost
                    ? ` (×${bulk.levelsBought})`
                    : undefined;
                const canAfford = singleCost !== null && state.scrap >= singleCost;
                const isWide = idx === mainUpgradeRows.length - 1;

                return (
                  <button
                    key={row.stat}
                    type="button"
                    disabled={!canAfford}
                    onClick={() => buyMain(row.stat)}
                    className={`flex items-center justify-between gap-1.5 rounded-md border px-2 py-2 text-left transition ${
                      isWide ? 'col-span-2' : ''
                    } ${
                      canAfford
                        ? 'border-slate-600 bg-slate-900/95 hover:border-amber-400/70 active:scale-[0.99]'
                        : 'border-slate-800/90 bg-slate-900/50 opacity-65'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="truncate font-mono text-[10.5px] font-bold text-slate-100">
                          {row.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 font-mono text-[10px]">
                        <span className="font-extrabold text-red-400">{row.value}</span>
                        <span className="truncate text-slate-400">{row.subtext}</span>
                      </div>
                    </div>
                    {renderCostBadge(displayCost, suffix)}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'units' && (
          <div className="grid grid-cols-1 gap-1.5">
            {state.turretSlots.map((slot) => {
              const archetype = TURRET_ARCHETYPES[slot.slotIndex];
              const unlockCost = getTurretUnlockCost(slot.slotIndex);
              const waveUnlocked = isTurretWaveUnlocked(state, slot.slotIndex);
              const canUnlock =
                !slot.isUnlocked && waveUnlocked && state.scrap >= unlockCost;

              const UnitIcon =
                slot.unitType === 'grenadier'
                  ? Sparkles
                  : slot.unitType === 'rocket_devastator'
                    ? Rocket
                    : slot.unitType === 'hulk_scorcher'
                      ? Flame
                      : Zap;

              if (!slot.isUnlocked) {
                return (
                  <button
                    key={slot.slotIndex}
                    type="button"
                    disabled={!canUnlock}
                    onClick={() =>
                      dispatch({
                        type: 'UNLOCK_TURRET',
                        payload: { slotIndex: slot.slotIndex },
                      })
                    }
                    className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-left transition ${
                      canUnlock
                        ? 'border-amber-500/60 bg-slate-900 hover:bg-slate-800/90 active:scale-[0.99]'
                        : 'border-slate-800 bg-slate-900/40 opacity-65'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-slate-800 text-slate-400">
                        <Lock className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate font-mono text-[11px] font-bold text-slate-100">
                          S0{slot.slotIndex + 1} · {archetype.displayName}
                        </div>
                        <div className="truncate font-mono text-[10px] text-slate-400">
                          {archetype.roleSummary}
                        </div>
                      </div>
                    </div>
                    {waveUnlocked ? (
                      renderCostBadge(unlockCost)
                    ) : (
                      <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-red-400">
                        WAVE {archetype.requiredWave}
                      </span>
                    )}
                  </button>
                );
              }

              const evoOptions = TURRET_EVOLUTIONS[slot.unitType];
              const activeEvo = slot.evolution
                ? evoOptions.find((o) => o.id === slot.evolution)
                : null;
              const readyToEvolve = canEvolveTurret(slot);

              return (
                <div
                  key={slot.slotIndex}
                  className="rounded-md border border-slate-700/80 bg-slate-900/90 p-2"
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <UnitIcon className="h-3.5 w-3.5 shrink-0 text-red-400" />
                      <span className="truncate font-mono text-[11px] font-bold text-slate-100">
                        {archetype.displayName}
                      </span>
                      <span className="rounded bg-slate-800 px-1 py-0.5 font-mono text-[9px] font-bold text-slate-300">
                        L{slot.level}
                      </span>
                      {activeEvo ? (
                        <span className="truncate rounded bg-emerald-500/20 px-1 py-0.5 font-mono text-[8.5px] font-extrabold text-emerald-300">
                          {activeEvo.name}
                        </span>
                      ) : slot.splashRadius > 0 ? (
                        <span className="font-mono text-[9px] text-orange-300">
                          AoE {slot.splashRadius}px
                        </span>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        dispatch({
                          type: 'SET_TURRET_PRIORITY',
                          payload: {
                            slotIndex: slot.slotIndex,
                            priority: getNextPriority(slot.targetingPriority),
                          },
                        })
                      }
                      className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] font-bold text-slate-200 hover:border-red-400/60"
                    >
                      {PRIORITY_LABELS[slot.targetingPriority]}
                    </button>
                  </div>

                  {/* Branching Specialization Choice at Level 10 */}
                  {readyToEvolve && (
                    <div className="mb-1.5 rounded border border-amber-500/60 bg-amber-500/10 p-1.5">
                      <div className="mb-1 font-mono text-[9px] font-extrabold uppercase tracking-wider text-amber-300">
                        LV.{TURRET_EVOLUTION_REQUIRED_LEVEL} EVOLUTION READY — PICK SPECIALIZATION
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        {evoOptions.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              dispatch({
                                type: 'EVOLVE_TURRET',
                                payload: { slotIndex: slot.slotIndex, evolution: opt.id },
                              })
                            }
                            className="rounded border border-amber-400/50 bg-slate-950/90 px-1.5 py-1 text-left font-mono transition hover:border-red-400 hover:bg-slate-900"
                          >
                            <div className="text-[9.5px] font-extrabold text-amber-200">
                              {opt.name}
                            </div>
                            <div className="text-[8.5px] leading-tight text-slate-300">
                              {opt.summary}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        {
                          stat: 'damage' as const,
                          label: `DMG L${slot.damageLevel}`,
                          val: `${formatCompactNumber(slot.damage)}`,
                          lvl: slot.damageLevel,
                        },
                        {
                          stat: 'fireRate' as const,
                          label: `SPD L${slot.fireRateLevel}`,
                          val: `${(1000 / slot.cooldownMs).toFixed(1)}/s`,
                          lvl: slot.fireRateLevel,
                        },
                        {
                          stat: 'range' as const,
                          label: `RNG L${slot.rangeLevel}`,
                          val: `${slot.range}`,
                          lvl: slot.rangeLevel,
                        },
                      ] as const
                    ).map((btn) => {
                      const singleCost = getTurretSingleCost(
                        slot.slotIndex,
                        btn.stat,
                        btn.lvl,
                      );
                      const canBuy = singleCost !== null && state.scrap >= singleCost;
                      return (
                        <button
                          key={btn.stat}
                          type="button"
                          disabled={!canBuy}
                          onClick={() => buyTurret(slot.slotIndex, btn.stat)}
                          className={`flex flex-col items-center justify-center rounded border px-1 py-1 font-mono transition ${
                            canBuy
                              ? 'border-slate-600 bg-slate-800/90 hover:border-amber-400/70'
                              : 'border-slate-800 bg-slate-950/60 opacity-60'
                          }`}
                        >
                          <span className="text-[8.5px] font-bold text-slate-400">
                            {btn.label}
                          </span>
                          <span className="text-[9.5px] font-extrabold text-slate-100">
                            {btn.val}
                          </span>
                          <div className="mt-0.5">{renderCostBadge(singleCost)}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {activeTab === 'drops' && (
          <div className="grid grid-cols-1 gap-1.5">
            {unlockedDropCount > 0 && (
              <button
                type="button"
                onClick={() => dispatch({ type: 'TOGGLE_AUTO_DEPLOY_DROPS' })}
                className={`flex items-center justify-between rounded-md border px-2.5 py-1.5 font-mono text-[10px] font-extrabold uppercase transition ${
                  state.autoDeployDrops
                    ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-300'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <RefreshCw className="h-3 w-3" />
                  Auto-Deploy Unlocked Drops on Cooldown
                </span>
                <span>{state.autoDeployDrops ? 'ON' : 'OFF'}</span>
              </button>
            )}
            {state.dropSlots.map((slot) => {
              const cfg =
                DROP_UNIT_CONFIGS.find((c) => c.dropType === slot.dropType) ??
                DROP_UNIT_CONFIGS[0];
              const waveUnlocked = isDropWaveUnlocked(state, slot.dropType);
              const unlockCost = getDropUnlockCost(slot.dropType);
              const canUnlock =
                !slot.isUnlocked && waveUnlocked && state.scrap >= unlockCost;

              if (!slot.isUnlocked) {
                return (
                  <button
                    key={slot.dropType}
                    type="button"
                    disabled={!canUnlock}
                    onClick={() =>
                      dispatch({
                        type: 'UNLOCK_DROP',
                        payload: { dropType: slot.dropType },
                      })
                    }
                    className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-left transition ${
                      canUnlock
                        ? 'border-red-500/70 bg-slate-900 hover:bg-slate-800/90 active:scale-[0.99]'
                        : 'border-slate-800 bg-slate-900/40 opacity-65'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-red-950/70 text-red-400">
                        <Orbit className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate font-mono text-[11px] font-bold text-slate-100">
                          {cfg.displayName}
                        </div>
                        <div className="truncate font-mono text-[10px] text-slate-400">
                          {cfg.roleSummary}
                        </div>
                      </div>
                    </div>
                    {waveUnlocked ? (
                      renderCostBadge(unlockCost)
                    ) : (
                      <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-red-400">
                        WAVE {cfg.requiredWave}
                      </span>
                    )}
                  </button>
                );
              }

              const combat = computeDropUnitCombatStats(slot.dropType, slot.level);
              const upgradeCost = getDropUpgradeCost(slot);
              const canUpgrade = upgradeCost !== null && state.scrap >= upgradeCost;

              return (
                <div
                  key={slot.dropType}
                  className="flex items-center justify-between gap-2 rounded-md border border-red-900/60 bg-slate-900/95 px-2.5 py-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Orbit className="h-3.5 w-3.5 shrink-0 text-red-400" />
                      <span className="truncate font-mono text-[11px] font-bold text-slate-100">
                        {cfg.displayName}
                      </span>
                      <span className="rounded bg-slate-800 px-1 py-0.5 font-mono text-[9px] font-bold text-amber-300">
                        Lv.{slot.level}/{MAX_UPGRADE_LEVEL}
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono text-[9.5px] text-slate-400">
                      HP {formatCompactNumber(combat.maxHp)} · DMG{' '}
                      {formatCompactNumber(combat.damage)} · CD{' '}
                      {(combat.deployCooldownMs / 1000).toFixed(0)}s
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!canUpgrade}
                    onClick={() => buyDropUpgrade(slot.dropType)}
                    className={`shrink-0 rounded-md border px-2 py-1.5 font-mono transition ${
                      canUpgrade
                        ? 'border-amber-500/60 bg-slate-800 hover:bg-slate-700'
                        : 'border-slate-800 bg-slate-950/60 opacity-60'
                    }`}
                  >
                    {renderCostBadge(upgradeCost)}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {activeTab === 'wall' && (
          <div className="grid grid-cols-1 gap-1.5">
            {wallUpgradeRows.map((row) => {
              const singleCost = getWallSingleCost(row.stat, row.currentLevel);
              const bulk = previewBulkCost(
                row.currentLevel,
                MAX_UPGRADE_LEVEL,
                bulkCount,
                (lvl) => getWallSingleCost(row.stat, lvl),
              );
              const displayCost =
                bulk && state.scrap >= bulk.totalCost ? bulk.totalCost : singleCost;
              const suffix =
                bulk && bulk.levelsBought > 1 && state.scrap >= bulk.totalCost
                  ? ` (×${bulk.levelsBought})`
                  : undefined;
              const canAfford = singleCost !== null && state.scrap >= singleCost;

              return (
                <button
                  key={row.stat}
                  type="button"
                  disabled={!canAfford}
                  onClick={() => buyWall(row.stat)}
                  className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-left transition ${
                    canAfford
                      ? 'border-slate-600 bg-slate-900/95 hover:border-amber-400/70 active:scale-[0.99]'
                      : 'border-slate-800/90 bg-slate-900/50 opacity-65'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-100">
                        {row.label}
                      </span>
                      <span className="font-mono text-xs font-extrabold text-emerald-400">
                        {row.value}
                      </span>
                    </div>
                    <div className="font-mono text-[10px] text-slate-400">
                      {row.subtext}
                    </div>
                  </div>
                  {renderCostBadge(displayCost, suffix)}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
