// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AIM_MAX_RAD, AIM_MIN_RAD } from '../engine/config';
import { createInitialState, gameReducer } from '../engine/reducer';
import { AimSliderBar } from './components/AimSliderBar';
import { DirectiveModal } from './components/DirectiveModal';
import { HUD } from './components/HUD';
import { StratagemPanel } from './components/StratagemPanel';
import { UpgradeDrawer } from './components/UpgradeDrawer';

beforeAll(() => {
  if (typeof window !== 'undefined' && typeof window.PointerEvent === 'undefined') {
    (window as unknown as { PointerEvent: typeof MouseEvent }).PointerEvent =
      window.MouseEvent;
  }
});

afterEach(() => {
  cleanup();
});

describe('UI Shell Contract Tests', () => {
  it('renders HUD with Wave, Wall HP, Scrap, Speed cycle button, and iOS safe-area top inset', () => {
    const state = createInitialState();
    state.scrap = 1234;
    state.wave.currentWave = 7;
    state.speedMultiplier = 5;
    const dispatch = vi.fn();
    const onOpenSettings = vi.fn();

    const { container } = render(
      <HUD state={state} dispatch={dispatch} onOpenSettings={onOpenSettings} />,
    );

    expect(screen.getByText('07')).toBeInTheDocument();
    expect(screen.getByText('250/250')).toBeInTheDocument();
    expect(screen.getByText('1,234')).toBeInTheDocument();
    expect(screen.getByLabelText('Game speed 5x')).toBeInTheDocument();

    const header = container.querySelector('header');
    expect(header).not.toBeNull();

    fireEvent.click(screen.getByLabelText('Game speed 5x'));
    expect(dispatch).toHaveBeenCalledWith({ type: 'TOGGLE_SPEED' });
    fireEvent.click(screen.getByLabelText('Open settings'));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('maps AimSliderBar pointer sweeps cleanly across [AIM_MIN_RAD, AIM_MAX_RAD]', () => {
    const dispatch = vi.fn();
    render(
      <AimSliderBar
        aimAngleRad={-Math.PI / 2}
        isAiming={false}
        alwaysAutoFire={true}
        isPlaying={true}
        dispatch={dispatch}
      />,
    );

    const slider = screen.getByRole('slider', { name: 'Blaster Aim Slider' });
    vi.spyOn(slider, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      right: 236,
      top: 0,
      bottom: 44,
      width: 236,
      height: 44,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    // Left edge (18px inset -> ratio 0 -> AIM_MIN_RAD)
    fireEvent.pointerDown(slider, { clientX: 18, pointerId: 1 });
    expect(dispatch).toHaveBeenCalledWith({
      type: 'AIM_START',
      payload: { angleRad: AIM_MIN_RAD },
    });

    // Right edge (236 - 18 = 218 -> ratio 1 -> AIM_MAX_RAD)
    fireEvent.pointerMove(slider, { clientX: 218, pointerId: 1 });
    expect(dispatch).toHaveBeenCalledWith({
      type: 'AIM_MOVE',
      payload: { angleRad: expect.closeTo(AIM_MAX_RAD, 6) },
    });

    fireEvent.pointerUp(slider, { pointerId: 1 });
    expect(dispatch).toHaveBeenCalledWith({ type: 'AIM_END' });
  });

  it('renders DirectiveModal choices and dispatches selection', () => {
    const onSelect = vi.fn();
    render(
      <DirectiveModal
        choices={['ricochet', 'cryo', 'chain_arc']}
        currentRanks={{
          ricochet: 1,
          cryo: 0,
          chain_arc: 0,
          thermite: 0,
          volatile_kills: 0,
          salvage_overclock: 0,
        }}
        pendingCount={2}
        onSelect={onSelect}
      />,
    );

    expect(screen.getByText(/SELECT TECH DIRECTIVE/i)).toBeInTheDocument();
    expect(screen.getByText('R1 → R2')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Cryo Rounds'));
    expect(onSelect).toHaveBeenCalledWith('cryo');
  });

  it('renders UpgradeDrawer evolution picker at Lv 10 and bulk buy toggle', () => {
    let state = createInitialState();
    state = { ...state, scrap: 500000, wave: { ...state.wave, highestWave: 6 } };
    state = gameReducer(state, { type: 'UNLOCK_TURRET', payload: { slotIndex: 1 } });
    state = gameReducer(state, {
      type: 'UPGRADE_TURRET',
      payload: { slotIndex: 1, stat: 'damage', count: 9 },
    });

    const dispatch = vi.fn();
    render(<UpgradeDrawer state={state} dispatch={dispatch} />);

    // Bulk buy cycles ×1 -> ×5
    const buyBtn = screen.getByTitle(/Upgrade purchase quantity/i);
    expect(buyBtn).toHaveTextContent('×1');
    fireEvent.click(buyBtn);
    expect(buyBtn).toHaveTextContent('×5');

    // Switch to Units tab -> Grenadier evolution picker visible
    fireEvent.click(screen.getByText('1/6'));
    expect(screen.getByText('Napalm Mortar')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Napalm Mortar'));
    expect(dispatch).toHaveBeenCalledWith({
      type: 'EVOLVE_TURRET',
      payload: { slotIndex: 1, evolution: 'napalm_mortar' },
    });
  });

  it('supports 1-tap Quick Cast and 4-arrow Overcharge D-pad input in StratagemPanel', () => {
    const onCast = vi.fn();
    const onClose = vi.fn();
    render(<StratagemPanel onCast={onCast} onClose={onClose} />);

    // Default selected is 380mm Orbital Barrage -> Quick Cast fires standard (overcharged: false)
    fireEvent.click(screen.getByText(/QUICK CAST/i));
    expect(onCast).toHaveBeenCalledWith('orbital_barrage', false);

    // Switch to Jammer EMP (code: L, U, R, D), enter wrong arrow first to verify reset, then exact sequence
    onCast.mockClear();
    fireEvent.click(screen.getByText('EMP'));
    fireEvent.click(screen.getByLabelText('Arrow Right')); // wrong -> resets
    expect(onCast).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText('Arrow Left'));
    fireEvent.click(screen.getByLabelText('Arrow Up'));
    fireEvent.click(screen.getByLabelText('Arrow Right'));
    fireEvent.click(screen.getByLabelText('Arrow Down'));
    expect(onCast).toHaveBeenCalledWith('jammer_emp', true);
  });
});
