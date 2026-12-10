import { useCallback, useRef } from 'react';
import { soundFX } from '../../audio/soundFX';
import { MAIN_TOWER_MUZZLE_Y, MAIN_TOWER_X } from '../../engine/config';
import type { GameAction } from '../../engine/types';
import type { CanvasViewportTransform } from '../../renderer/canvasRenderer';

interface UsePointerAimOptions {
  canvasRef: React.RefObject<HTMLCanvasElement>;
  transformRef: React.MutableRefObject<CanvasViewportTransform>;
  dispatch: (action: GameAction) => void;
  enabled: boolean;
}

export function usePointerAim({
  canvasRef,
  transformRef,
  dispatch,
  enabled,
}: UsePointerAimOptions) {
  const activePointerIdRef = useRef<number | null>(null);

  const computeAngleFromEvent = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>): number | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const { scale, offsetX, offsetY } = transformRef.current;
      if (scale <= 0) return null;

      const logicalX = (e.clientX - rect.left - offsetX) / scale;
      const logicalY = (e.clientY - rect.top - offsetY) / scale;

      return Math.atan2(logicalY - MAIN_TOWER_MUZZLE_Y, logicalX - MAIN_TOWER_X);
    },
    [canvasRef, transformRef],
  );

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      soundFX.unlock();
      if (!enabled) return;
      e.preventDefault();
      activePointerIdRef.current = e.pointerId;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure on synthetic pointers
      }
      const angleRad = computeAngleFromEvent(e);
      if (angleRad !== null) {
        dispatch({ type: 'AIM_START', payload: { angleRad } });
      }
    },
    [computeAngleFromEvent, dispatch, enabled],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!enabled) return;
      if (activePointerIdRef.current !== e.pointerId) return;
      e.preventDefault();
      const angleRad = computeAngleFromEvent(e);
      if (angleRad !== null) {
        dispatch({ type: 'AIM_MOVE', payload: { angleRad } });
      }
    },
    [computeAngleFromEvent, dispatch, enabled],
  );

  const endAim = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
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

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: endAim,
    onPointerCancel: endAim,
  };
}
