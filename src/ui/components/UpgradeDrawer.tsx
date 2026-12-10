import { useState } from 'react';
import {
  Bot,
  Crosshair,
  Flame,
  Lock,
  Rocket,
  Shield,
  Sparkles,
  Wrench,
  Zap,
} from 'lucide-react';
import { TURRET_ARCHETYPES } from '../../engine/config';
import {
  getMainTowerUpgradeCost,
  getNextMultiShotTierLabel,
  getTurretUnlockCost,
  getTurretUpgradeCost,
  getWallUpgradeCost,
} from '../../engine/selectors';
import type {
  GameAction,
  GameState,
  MainTowerUpgradeStat,
  TurretPriority,
  TurretSlotIndex,
  TurretUpgradeStat,
  WallUpgradeStat,
} from '../../engine/types';

type DrawerTab = 'grunt' | 'units' | 'wall';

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
  nearest_to_wall: 'NEAR WALL',
  lowest_hp: 'LOW HP',
  highest_hp: 'HIGH HP',
};

function getNextPriority(current: TurretPriority): TurretPriority {
  const idx = PRIORITY_CYCLE.indexOf(current);
  return PRIORITY_CYCLE[(idx + 1) % PRIORITY_CYCLE.length] ?? 'nearest_to_wall';
}

export function UpgradeDrawer({ state, dispatch }: UpgradeDrawerProps) {
  const [activeTab, setActiveTab] = useState<DrawerTab>('grunt');

  const buyMain = (stat: MainTowerUpgradeStat) => {
    dispatch({ type: 'UPGRADE_MAIN_TOWER', payload: { stat } });
  };

  const buyWall = (stat: WallUpgradeStat) => {
    dispatch({ type: 'UPGRADE_WALL', payload: { stat } });
  };

  const buyTurret = (slotIndex: TurretSlotIndex, stat: TurretUpgradeStat) => {
    dispatch({ type: 'UPGRADE_TURRET', payload: { slotIndex, stat } });
  };

  const renderCostBadge = (cost: number | null) => {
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
        <Wrench className="h-2.5 w-2.5" />
        {cost}
      </span>
    );
  };

  const mainUpgradeRows: Array<{
    stat: MainTowerUpgradeStat;
    label: string;
    value: string;
    subtext: string;
    cost: number | null;
  }> = [
    {
      stat: 'damage',
      label: 'Laser Damage',
      value: `${state.mainTower.damage}`,
      subtext: `Lv.${state.mainTower.damageLevel} (+6)`,
      cost: getMainTowerUpgradeCost(state.mainTower, 'damage'),
    },
    {
      stat: 'fireRate',
      label: 'Fire Rate',
      value: `${(1000 / state.mainTower.cooldownMs).toFixed(1)}/s`,
      subtext: `Lv.${state.mainTower.fireRateLevel} (${state.mainTower.cooldownMs}ms)`,
      cost: getMainTowerUpgradeCost(state.mainTower, 'fireRate'),
    },
    {
      stat: 'speed',
      label: 'Bolt Velocity',
      value: `${state.mainTower.projectileSpeed}`,
      subtext: `Lv.${state.mainTower.speedLevel} (+45 px/s)`,
      cost: getMainTowerUpgradeCost(state.mainTower, 'speed'),
    },
    {
      stat: 'crit',
      label: 'Crit Optics',
      value: `${(state.mainTower.critChance * 100).toFixed(1)}%`,
      subtext: `Lv.${state.mainTower.critLevel} (2x dmg)`,
      cost: getMainTowerUpgradeCost(state.mainTower, 'crit'),
    },
    {
      stat: 'multiShot',
      label: 'Multi-Shot / Pierce',
      value: `${state.mainTower.projectileCount}x / P${state.mainTower.pierceCount}`,
      subtext:
        getNextMultiShotTierLabel(state.mainTower.multiShotLevel) ?? 'All tiers installed',
      cost: getMainTowerUpgradeCost(state.mainTower, 'multiShot'),
    },
  ];

  const wallUpgradeRows: Array<{
    stat: WallUpgradeStat;
    label: string;
    value: string;
    subtext: string;
    cost: number | null;
  }> = [
    {
      stat: 'maxHp',
      label: 'Max Integrity',
      value: `${state.wall.maxHp} HP`,
      subtext: `Lv.${state.wall.levelHp} (+60 HP)`,
      cost: getWallUpgradeCost(state.wall, 'maxHp'),
    },
    {
      stat: 'armor',
      label: 'Reinforced Plating',
      value: `-${state.wall.armor} dmg`,
      subtext: `Lv.${state.wall.levelArmor} (+2 soak, 70% cap)`,
      cost: getWallUpgradeCost(state.wall, 'armor'),
    },
    {
      stat: 'regen',
      label: 'Nanite Auto-Repair',
      value: `${state.wall.hpRegenPerSec.toFixed(1)}/s`,
      subtext: `Lv.${state.wall.levelRegen} (+1.5 HP/s)`,
      cost: getWallUpgradeCost(state.wall, 'regen'),
    },
  ];

  const unlockedUnitCount = state.turretSlots.filter((s) => s.isUnlocked).length;

  return (
    <section
      aria-label="Fabricator Upgrade Console"
      className="relative z-20 flex h-[28dvh] min-h-[192px] max-h-[250px] shrink-0 flex-col border-t border-slate-700/80 bg-slate-950/95"
    >
      {/* Segmented Tab Strip + Auto-Fire Toggle */}
      <div className="flex shrink-0 items-center justify-between gap-1.5 border-b border-slate-800 px-2 py-1.5">
        <div className="grid flex-1 grid-cols-3 gap-1 rounded-md bg-slate-900 p-0.5">
          <button
            type="button"
            onClick={() => setActiveTab('grunt')}
            className={`flex items-center justify-center gap-1 rounded py-1 font-mono text-[11px] font-bold uppercase tracking-wide transition ${
              activeTab === 'grunt'
                ? 'bg-red-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            Grunt
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('units')}
            className={`flex items-center justify-center gap-1 rounded py-1 font-mono text-[11px] font-bold uppercase tracking-wide transition ${
              activeTab === 'units'
                ? 'bg-red-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Bot className="h-3.5 w-3.5" />
            Units ({unlockedUnitCount}/4)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('wall')}
            className={`flex items-center justify-center gap-1 rounded py-1 font-mono text-[11px] font-bold uppercase tracking-wide transition ${
              activeTab === 'wall'
                ? 'bg-red-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Shield className="h-3.5 w-3.5" />
            Wall
          </button>
        </div>

        <button
          type="button"
          onClick={() => dispatch({ type: 'TOGGLE_AUTO_FIRE' })}
          className={`flex shrink-0 items-center gap-1 rounded-md border px-2 py-1.5 font-mono text-[10px] font-bold uppercase transition ${
            state.aim.alwaysAutoFire
              ? 'border-red-500/80 bg-red-500/20 text-red-300'
              : 'border-slate-700 bg-slate-900 text-slate-400'
          }`}
          title="Toggle Always Auto-Fire vs Hold-to-Fire"
        >
          <Zap className="h-3 w-3" />
          {state.aim.alwaysAutoFire ? 'AUTO' : 'HOLD'}
        </button>
      </div>

      {/* Scrollable Upgrade Body */}
      <div className="flex-1 overflow-y-auto px-2 py-1.5">
        {activeTab === 'grunt' && (
          <div className="grid grid-cols-2 gap-1.5">
            {mainUpgradeRows.map((row, idx) => {
              const canAfford = row.cost !== null && state.scrap >= row.cost;
              const isWide = idx === mainUpgradeRows.length - 1;
              return (
                <button
                  key={row.stat}
                  type="button"
                  disabled={!canAfford}
                  onClick={() => buyMain(row.stat)}
                  className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-left transition ${
                    isWide ? 'col-span-2' : ''
                  } ${
                    canAfford
                      ? 'border-slate-600 bg-slate-900/95 hover:border-amber-400/70 active:scale-[0.99]'
                      : 'border-slate-800/90 bg-slate-900/50 opacity-65'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-mono text-[11px] font-bold text-slate-100">
                        {row.label}
                      </span>
                      <span className="font-mono text-[11px] font-extrabold text-red-400">
                        {row.value}
                      </span>
                    </div>
                    <div className="truncate font-mono text-[10px] text-slate-400">
                      {row.subtext}
                    </div>
                  </div>
                  {renderCostBadge(row.cost)}
                </button>
              );
            })}
          </div>
        )}

        {activeTab === 'units' && (
          <div className="grid grid-cols-1 gap-1.5">
            {state.turretSlots.map((slot) => {
              const archetype = TURRET_ARCHETYPES[slot.slotIndex];
              const unlockCost = getTurretUnlockCost(slot.slotIndex);
              const canUnlock = !slot.isUnlocked && state.scrap >= unlockCost;

              const UnitIcon =
                slot.unitType === 'grenadier'
                  ? Sparkles
                  : slot.unitType === 'heavy_devastator'
                    ? Zap
                    : slot.unitType === 'rocket_devastator'
                      ? Rocket
                      : Flame;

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
                    {renderCostBadge(unlockCost)}
                  </button>
                );
              }

              const dmgCost = getTurretUpgradeCost(slot, 'damage');
              const frCost = getTurretUpgradeCost(slot, 'fireRate');
              const rngCost = getTurretUpgradeCost(slot, 'range');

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
                      {slot.splashRadius > 0 && (
                        <span className="font-mono text-[9px] text-orange-300">
                          AoE {slot.splashRadius}px
                        </span>
                      )}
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

                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        {
                          stat: 'damage' as const,
                          label: 'DMG',
                          val: `${slot.damage}`,
                          cost: dmgCost,
                        },
                        {
                          stat: 'fireRate' as const,
                          label: 'RATE',
                          val: `${(1000 / slot.cooldownMs).toFixed(1)}/s`,
                          cost: frCost,
                        },
                        {
                          stat: 'range' as const,
                          label: 'RNG',
                          val: `${slot.range}`,
                          cost: rngCost,
                        },
                      ] as const
                    ).map((btn) => {
                      const canBuy = btn.cost !== null && state.scrap >= btn.cost;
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
                          <span className="text-[9px] font-bold text-slate-400">
                            {btn.label} <span className="text-slate-100">{btn.val}</span>
                          </span>
                          <div className="mt-0.5">{renderCostBadge(btn.cost)}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {activeTab === 'wall' && (
          <div className="grid grid-cols-1 gap-1.5">
            {wallUpgradeRows.map((row) => {
              const canAfford = row.cost !== null && state.scrap >= row.cost;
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
                  {renderCostBadge(row.cost)}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
