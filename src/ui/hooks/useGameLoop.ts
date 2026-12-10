import { useCallback, useEffect, useRef, useState } from 'react';
import { soundFX } from '../../audio/soundFX';
import { createInitialState, reduceWithEvents } from '../../engine/reducer';
import { extractPersistedProgress } from '../../engine/selectors';
import { stepSimulation } from '../../engine/tick';
import type { GameAction, GameState, PersistedProgress } from '../../engine/types';
import {
  clearSavedProgress,
  exportProgressJson,
  importProgressJson,
  isUsingMemoryFallback,
  loadMigratedProgress,
  saveProgressDebounced,
  saveProgressNow,
} from '../../persistence/saveAdapter';
import {
  CanvasRenderer,
  type CanvasViewportTransform,
} from '../../renderer/canvasRenderer';

const UI_SYNC_INTERVAL_MS = 80; // ~12.5 Hz React HUD sync

const PERSISTING_ACTIONS = new Set<GameAction['type']>([
  'UPGRADE_MAIN_TOWER',
  'UNLOCK_TURRET',
  'UPGRADE_TURRET',
  'SET_TURRET_PRIORITY',
  'UPGRADE_WALL',
  'TOGGLE_AUTO_FIRE',
]);

export interface UseGameLoopResult {
  canvasRef: React.RefObject<HTMLCanvasElement>;
  transformRef: React.MutableRefObject<CanvasViewportTransform>;
  uiState: GameState;
  dispatch: (action: GameAction) => void;
  soundMuted: boolean;
  toggleMute: () => void;
  storageFallback: boolean;
  waveBanner: string | null;
  exportSave: () => string;
  importSave: (json: string) => boolean;
  resetSave: () => Promise<void>;
}

export function useGameLoop(): UseGameLoopResult {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<CanvasRenderer | null>(null);
  if (!rendererRef.current) {
    rendererRef.current = new CanvasRenderer();
  }

  const stateRef = useRef<GameState>(createInitialState());
  const soundMutedRef = useRef<boolean>(false);
  const transformRef = useRef<CanvasViewportTransform>({
    cssWidth: 400,
    cssHeight: 720,
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    dpr: 1,
  });

  const [uiState, setUiState] = useState<GameState>(() => stateRef.current);
  const [soundMuted, setSoundMuted] = useState<boolean>(false);
  const [storageFallback, setStorageFallback] = useState<boolean>(false);
  const [waveBanner, setWaveBanner] = useState<string | null>(null);
  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showBanner = useCallback((message: string, durationMs = 2600) => {
    if (bannerTimerRef.current) {
      clearTimeout(bannerTimerRef.current);
    }
    setWaveBanner(message);
    bannerTimerRef.current = setTimeout(() => {
      setWaveBanner(null);
      bannerTimerRef.current = null;
    }, durationMs);
  }, []);

  const persistCurrentState = useCallback((immediate: boolean) => {
    const snapshot = extractPersistedProgress(
      stateRef.current,
      soundMutedRef.current,
      Date.now(),
    );
    if (immediate) {
      void saveProgressNow(snapshot).then(() => {
        setStorageFallback(isUsingMemoryFallback());
      });
    } else {
      saveProgressDebounced(snapshot, 180);
      setStorageFallback(isUsingMemoryFallback());
    }
  }, []);

  const dispatch = useCallback(
    (action: GameAction) => {
      const prevState = stateRef.current;
      const { state: nextState, events } = reduceWithEvents(prevState, action);
      stateRef.current = nextState;

      if (events.length > 0) {
        rendererRef.current?.ingestEvents(events);
        soundFX.handleEvents(events);
      }

      if (
        action.type === 'START_WAVE' ||
        action.type === 'ADVANCE_WAVE' ||
        action.type === 'RETRY_WAVE'
      ) {
        rendererRef.current?.clearEffects();
        const w = nextState.wave.currentWave;
        const msg =
          w % 5 === 0
            ? `WAVE ${w} // ORBITAL COMMANDER SIGNATURE DETECTED`
            : `WAVE ${w} // HUMAN ASSAULT SQUAD DETECTED — COMMENCING TERMINATION`;
        showBanner(msg);
      }

      if (PERSISTING_ACTIONS.has(action.type) && nextState !== prevState) {
        persistCurrentState(false);
      }

      setUiState(nextState);
    },
    [persistCurrentState, showBanner],
  );

  const toggleMute = useCallback(() => {
    const nextMuted = !soundMutedRef.current;
    soundMutedRef.current = nextMuted;
    soundFX.setMuted(nextMuted);
    setSoundMuted(nextMuted);
    persistCurrentState(false);
  }, [persistCurrentState]);

  const exportSave = useCallback(() => {
    const progress = extractPersistedProgress(
      stateRef.current,
      soundMutedRef.current,
      Date.now(),
    );
    return exportProgressJson(progress);
  }, []);

  const importSave = useCallback(
    (json: string): boolean => {
      const imported: PersistedProgress | null = importProgressJson(json);
      if (!imported) return false;
      soundMutedRef.current = imported.settings.soundMuted;
      soundFX.setMuted(imported.settings.soundMuted);
      setSoundMuted(imported.settings.soundMuted);
      const { state: hydrated } = reduceWithEvents(stateRef.current, {
        type: 'HYDRATE_SAVE',
        payload: { progress: imported },
      });
      stateRef.current = hydrated;
      rendererRef.current?.clearEffects();
      setUiState(hydrated);
      void saveProgressNow(imported).then(() => {
        setStorageFallback(isUsingMemoryFallback());
      });
      return true;
    },
    [],
  );

  const resetSave = useCallback(async () => {
    await clearSavedProgress();
    const { state: fresh } = reduceWithEvents(stateRef.current, { type: 'RESET_SAVE' });
    stateRef.current = fresh;
    rendererRef.current?.clearEffects();
    setUiState(fresh);
    setStorageFallback(isUsingMemoryFallback());
  }, []);

  // Hydrate persisted progress on mount
  useEffect(() => {
    let active = true;
    void loadMigratedProgress().then((saved) => {
      if (!active) return;
      setStorageFallback(isUsingMemoryFallback());
      if (!saved) return;

      soundMutedRef.current = saved.settings.soundMuted;
      soundFX.setMuted(saved.settings.soundMuted);
      setSoundMuted(saved.settings.soundMuted);

      const { state: hydrated } = reduceWithEvents(stateRef.current, {
        type: 'HYDRATE_SAVE',
        payload: { progress: saved },
      });
      stateRef.current = hydrated;
      setUiState(hydrated);
    });
    return () => {
      active = false;
    };
  }, []);

  // Auto-pause on tab switch or app backgrounding
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden && stateRef.current.phase === 'playing') {
        dispatch({ type: 'SET_PAUSED', payload: { paused: true } });
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [dispatch]);

  // High-DPI canvas sizing via ResizeObserver
  useEffect(() => {
    const canvas = canvasRef.current;
    const renderer = rendererRef.current;
    if (!canvas || !renderer) return;

    const updateSize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const cssW = Math.max(1, Math.floor(rect.width));
      const cssH = Math.max(1, Math.floor(rect.height));

      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;

      transformRef.current = renderer.computeTransform(cssW, cssH, dpr);
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    if (canvas.parentElement) {
      observer.observe(canvas.parentElement);
    }
    window.addEventListener('resize', updateSize);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, []);

  // Primary 60fps RAF loop with 12Hz throttled React HUD updates
  useEffect(() => {
    let rafId = 0;
    let lastFrameMs = performance.now();
    let lastUiSyncMs = lastFrameMs;

    const loop = (nowMs: number) => {
      const rawDtMs = Math.max(0, nowMs - lastFrameMs);
      lastFrameMs = nowMs;

      const renderer = rendererRef.current;
      const prevState = stateRef.current;

      if (prevState.phase === 'playing') {
        const { state: nextState, events } = stepSimulation(prevState, rawDtMs);
        stateRef.current = nextState;

        if (events.length > 0) {
          renderer?.ingestEvents(events);
          soundFX.handleEvents(events);

          // Persist ONLY on discrete wave completion/failure events
          const shouldPersist = events.some(
            (ev) => ev.type === 'WAVE_CLEARED' || ev.type === 'WAVE_FAILED',
          );
          if (shouldPersist) {
            persistCurrentState(true);
            setUiState(nextState);
            lastUiSyncMs = nowMs;
          }
        }

        if (nowMs - lastUiSyncMs >= UI_SYNC_INTERVAL_MS) {
          lastUiSyncMs = nowMs;
          setUiState(stateRef.current);
        }
      }

      renderer?.updateEffects(Math.min(rawDtMs, 50) / 1000);

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx && renderer) {
        renderer.render(ctx, stateRef.current, transformRef.current);
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      if (bannerTimerRef.current) {
        clearTimeout(bannerTimerRef.current);
      }
    };
  }, [persistCurrentState]);

  return {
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
  };
}
